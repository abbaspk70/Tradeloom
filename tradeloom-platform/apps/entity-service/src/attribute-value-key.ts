/**
 * The key a value created from a label gets (the CSV import and drafted entities):
 * the label in lower case, spaces as dashes ("Cosmic Orange" → "cosmic-orange").
 */
export const attributeValueKey = (label: string) =>
  label.toLowerCase().replace(/\s+/g, '-');
