/** The plural of a record label shown in the import and export tabs ("Entity" → "Entities"). */
export function pluralLabel(label: string): string {
  return /[^aeiou]y$/i.test(label) ? `${label.slice(0, -1)}ies` : `${label}s`;
}

/** "1 entity", "4 entities" */
export function countLabel(count: number, label: string): string {
  return `${count} ${count === 1 ? label : pluralLabel(label)}`;
}
