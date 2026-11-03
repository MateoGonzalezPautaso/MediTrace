/** An open low-stock alert (HU20). It only informs: nothing is bought. */
export interface StockAlert {
  id: number;
  medication_id: number;
  medication_name: string;
  presentation: string;
  /** Doses the current stock covers. */
  remaining_doses: number;
  /** Threshold the person had set when the alert opened. */
  threshold_doses: number;
  created_at: string;
}