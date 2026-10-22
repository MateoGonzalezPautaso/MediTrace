export interface SchedulePayload {
  times: string[];
}

export interface TreatmentSchedule extends SchedulePayload {
  treatment_id: number;
  frequency_hours: number | null;
  /**
   * Horarios que pide la frecuencia: uno por toma del día si se repite todos los días
   * igual, o uno solo (el de la primera toma) si no, como cada 5 o cada 48 horas.
   */
  required_times: number;
}
