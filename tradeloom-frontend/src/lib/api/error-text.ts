import {
  API_ERRORS,
  IMPORT_RECORD_KINDS,
  isApiErrorCode,
  readContractMessage,
  readDraftMessage,
  readImportMessage,
  templateReader,
  type ApiErrorCode,
  type ApiErrorValues,
  type ContractMessageKey,
  type ContractMessageValues,
} from '@tradeloom/contracts';

// The text an API error shows in the reader's language (docs/design/languages.md, step 4):
// a known code's message (`apiErrors.<code>`), else the API's own (English) message. The
// translator is set by I18nProvider for the language on screen; ApiError is made outside
// React, so it cannot use a hook.

/** A message of the `apiErrors` namespace with its values */
export type ErrorTranslate = (key: ApiErrorCode | GenericErrorKey, values?: ApiErrorValues) => string;
type GenericErrorKey = 'unknown' | 'serverErrorRef' | 'tooManyRequestsGeneric';

let translate: ErrorTranslate | null = null;

export function setErrorTranslator(next: ErrorTranslate): void {
  translate = next;
}

/** A message of the `contractMessages` namespace with its values */
export type ContractTranslate = (key: ContractMessageKey, values?: ContractMessageValues) => string;

let translateContract: ContractTranslate | null = null;

export function setContractTranslator(next: ContractTranslate): void {
  translateContract = next;
}

/** A contract's own validation message (CONTRACT_MESSAGES) in the reader's language; any other text as it is */
export function contractText(message: string, tr: ContractTranslate | null = translateContract): string {
  const known = tr ? readContractMessage(message) : null;
  return known && tr ? tr(known.key, known.values) : message;
}

/** A message of the `importMessages` namespace with its values */
export type ImportTranslate = (key: string, values?: ContractMessageValues) => string;

let translateImport: ImportTranslate | null = null;

export function setImportTranslator(next: ImportTranslate): void {
  translateImport = next;
}

const readApiErrorText = templateReader(API_ERRORS);
const KIND_KEYS = new Map(Object.entries(IMPORT_RECORD_KINDS).map(([key, english]) => [english as string, key]));

/**
 * An import's row error in the reader's language: a row error of IMPORT_MESSAGES (its record
 * kind and its inner error translated too), else an API error's or a contract's message the
 * row carries, else the text as it is
 */
export function importErrorText(
  text: string,
  tr: ImportTranslate | null = translateImport,
  trApi: ErrorTranslate | null = translate,
  trContract: ContractTranslate | null = translateContract,
): string {
  const known = tr ? readImportMessage(text) : null;
  if (known && tr) {
    const values = { ...known.values };
    const kind = values.what === undefined ? undefined : KIND_KEYS.get(values.what);
    if (kind) values.what = tr(`kinds.${kind}`);
    if (values.error !== undefined) values.error = importErrorText(values.error, tr, trApi, trContract);
    return tr(known.key, values);
  }
  const api = trApi ? readApiErrorText(text) : null;
  if (api && trApi) return trApi(api.key, api.values);
  return contractText(text, trContract);
}

let translateDraft: ImportTranslate | null = null;

export function setDraftTranslator(next: ImportTranslate): void {
  translateDraft = next;
}

// The page text fields a trade-in draft's warning names ({field}); others shown as sent
const DRAFT_FIELDS = new Set(['description', 'seoTitle', 'seoDescription', 'descriptionTemplate', 'seoTitleTemplate', 'seoDescriptionTemplate', 'faq']);

/**
 * A draft's warning or a skipped draft's reason (stored English, DRAFT_MESSAGES) in the
 * reader's language, its field name too; else an API error's or a contract's message, else as it is
 */
export function draftText(text: string, tr: ImportTranslate | null = translateDraft): string {
  const known = tr ? readDraftMessage(text) : null;
  if (known && tr) {
    const values = { ...known.values };
    if (values.field !== undefined && DRAFT_FIELDS.has(values.field)) values.field = tr(`fields.${values.field}`);
    return tr(known.key, values);
  }
  return importErrorText(text);
}

/** A validation answer's field errors ({ field, message }), each known message translated */
function validationText(body: unknown, tr: ContractTranslate | null): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const { errors } = body as { errors?: unknown };
  if (!Array.isArray(errors) || errors.length === 0) return null;
  const texts = errors.map((entry: unknown) => {
    const { field, message } = (entry ?? {}) as { field?: unknown; message?: unknown };
    const text = String(message ?? '');
    const translated = contractText(text, tr);
    if (translated !== text) return translated;
    return typeof field === 'string' && field ? `${field}: ${text}` : text;
  });
  return texts.join('; ');
}

/** What the API answered: its status, body and the request's correlation id */
export interface ErrorAnswer {
  status: number;
  body: unknown;
  correlationId?: string;
}

/** The API's own message: a string, or a validation's list of them */
function apiMessage(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const { message } = body as { message?: unknown };
  if (typeof message === 'string' && message) return message;
  if (Array.isArray(message) && message.length > 0) return message.map(String).join('; ');
  return null;
}

/** The error's code and values, when the API sent a code this frontend knows */
export function errorCode(body: unknown): { code?: ApiErrorCode; values?: ApiErrorValues } {
  if (typeof body !== 'object' || body === null) return {};
  const { code, values } = body as { code?: unknown; values?: unknown };
  if (!isApiErrorCode(code)) return {};
  return typeof values === 'object' && values !== null ? { code, values: values as ApiErrorValues } : { code };
}

/**
 * The text to show: the code's message in the reader's language; a server failure as a
 * general sentence with its reference (the logs' correlation id); a rate limit as a general
 * sentence; otherwise the API's message (screens not moved yet: English)
 */
export function errorText(
  answer: ErrorAnswer,
  tr: ErrorTranslate | null = translate,
  trContract: ContractTranslate | null = translateContract,
): string {
  const { code, values } = errorCode(answer.body);
  const ref = answer.correlationId;
  if (answer.status >= 500 && (!code || code === 'serverError')) {
    if (tr) return ref ? tr('serverErrorRef', { ref }) : tr('serverError');
    const message = apiMessage(answer.body) ?? 'An error occurred';
    return ref ? `${message} (ref ${ref})` : message;
  }
  if (code && tr) return tr(code, values);
  if (answer.status === 429 && tr) return tr('tooManyRequestsGeneric');
  if (answer.status === 400) {
    const validation = validationText(answer.body, trContract);
    if (validation) return validation;
  }
  return apiMessage(answer.body) ?? (tr ? tr('unknown') : 'An error occurred');
}
