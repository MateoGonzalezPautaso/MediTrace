export interface SchedulePayload {
  times: string[];
}

export interface TreatmentSchedule extends SchedulePayload {
  treatment_id: number;
  frequency_hours: number;
  /** Horarios por día que pide la frecuencia, o null si no se repite todos los días igual. */
  required_times: number | null;
}
