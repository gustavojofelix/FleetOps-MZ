/** What a stored file belongs to; also the folder in the bucket. */
export type FileKind = 'documents' | 'fuel' | 'expenses' | 'company' | 'deliveries' | 'incidents' | 'inspections';

/**
 * Files attached to records (document scans, receipts, proof of delivery, photos of incidents and
 * inspections). Records keep only the file name; the content lives in the backend's storage (SupabaseFileStorage).
 */
export abstract class FileStorage {
  /**
   * Brings the record's stored file in line with the form: uploads `file` (replacing any previous
   * one), or removes the stored file when `cleared` is true and no new file was chosen.
   */
  abstract sync(kind: FileKind, recordId: string, file: File | null, cleared: boolean): Promise<void>;

  /**
   * Short-lived URL to open the record's file, or null when there is none. `fileName` picks the
   * one the record names: a receipt replaced in the Driver app leaves the earlier file behind.
   */
  abstract openUrl(kind: FileKind, recordId: string, fileName?: string | null): Promise<string | null>;

  /** Short-lived URLs of several files of a record, by file name; one that is not stored is left out. */
  abstract urls(kind: FileKind, recordId: string, fileNames: readonly string[]): Promise<Map<string, string>>;

  /** Removes every file of the record (when the record is deleted). */
  abstract removeAll(kind: FileKind, recordId: string): Promise<void>;
}
