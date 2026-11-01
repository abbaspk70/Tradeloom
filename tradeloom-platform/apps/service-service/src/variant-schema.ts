// A service template's variantSchema JSON, as the service code reads it
export interface VariantSchemaOption {
  key: string;
  label?: string;
  active?: boolean;
}

export interface VariantSchema {
  type?: string;
  key?: string;
  label?: string;
  options?: VariantSchemaOption[];
}
