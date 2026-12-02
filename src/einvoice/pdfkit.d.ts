declare module 'pdfkit/output' {
  export function toBytes(doc: unknown): Promise<Uint8Array>;
  export function toBlob(doc: unknown): Promise<Blob>;
}
