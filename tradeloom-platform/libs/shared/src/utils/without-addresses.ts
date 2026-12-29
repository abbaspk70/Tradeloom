/** Email addresses taken out of a text (an SMTP error, an alert): logs and alerts never hold one */
export const withoutAddresses = (text: string): string =>
  text.replace(/[^\s<>"'@,;:]+@[^\s<>"'@,;:]+/g, '<address>');
