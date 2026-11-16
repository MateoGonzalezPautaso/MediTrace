import { CheckCircle2, Info, Package, Pill } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useActiveMedicationIds } from '../../hooks/useActiveMedicationIds';
import { useMedications } from '../../hooks/useMedications';
import { useStockAlerts } from '../../hooks/useStockAlerts';
import type { Medication, MedicationPayload } from '../../types/medication';
import { normalizeStockValue } from '../../utils/medication';
import { StockAlerts } from './StockAlerts';
import { StockItem } from './StockItem';

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * «Stock y reposición» (HU18–HU20): how much is left of each medication and the
 * open low-stock alerts, with a quick way to update the quantity. The stock is
 * what the person reports; MediTrace only deducts the doses registered as taken.
 */
export function StockPage() {
  const { medications, isLoading, loadError, reload, updateMedication } = useMedications();
  const stock = useStockAlerts();
  const activeMedicationIds = useActiveMedicationIds();
  // `/stock?medicamento=ID` (from Mi lista or a treatment) starts with that update
  // open; its form takes the focus once the list loads. The parameter is read once.
  const [searchParams, setSearchParams] = useSearchParams();
  const [editingId, setEditingId] = useState<number | null>(() => {
    const requested = Number(searchParams.get('medicamento'));
    return Number.isInteger(requested) && requested > 0 ? requested : null;
  });
  const [focusRequests, setFocusRequests] = useState<Readonly<Record<number, number>>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // A reload of the page should not open the update again.
    if (searchParams.has('medicamento')) setSearchParams(new URLSearchParams(), { replace: true });
  }, [searchParams, setSearchParams]);

  const alertsByMedication = new Map(stock.alerts.map((alert) => [alert.medication_id, alert]));
  // Low stock first, then the API's order.
  const ordered = [...medications].sort((first, second) => Number(alertsByMedication.has(second.id)) - Number(alertsByMedication.has(first.id)));
  const uninformed = medications.filter((medication) => normalizeStockValue(medication.stock_quantity) === null).length;

  function returnFocus(medicationId: number) {
    setFocusRequests((current) => ({ ...current, [medicationId]: (current[medicationId] ?? 0) + 1 }));
  }

  function startEditing(medicationId: number) {
    setNotice(null);
    setEditingId(medicationId);
  }

  function cancelEditing(medicationId: number) {
    setEditingId(null);
    returnFocus(medicationId);
  }

  async function save(medication: Medication, changes: Partial<MedicationPayload>): Promise<void> {
    // A rejection is shown by the form, which stays open with the values.
    if (Object.keys(changes).length > 0) {
      const updated = await updateMedication(medication.id, changes);
      // Changing the stock or the threshold opens or closes the alert right away (HU20).
      stock.reload();
      setNotice(`Se guardó el stock de «${updated.name}».`);
    }
    setEditingId(null);
    returnFocus(medication.id);
  }

  function openUpdate(medicationId: number) {
    startEditing(medicationId);
    // After the form renders: bring the medication into view; the form focuses its first field.
    window.setTimeout(() => {
      document.querySelector<HTMLElement>(`.stock-list [data-medication-id="${medicationId}"]`)?.scrollIntoView({ block: 'center' });
    }, 0);
  }


  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content stock-page focus:outline-none">
      <div className="stock-page-heading">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Stock y reposición</h1>
        <p className="mt-3 max-w-3xl text-muted">
          Cuántas unidades te quedan de cada medicamento. Cada toma que registrás como realizada se descuenta sola; cuando compres o
          recibas más, actualizá la cantidad acá.
        </p>
      </div>

      <div aria-live="polite" className="stock-page-notice">{notice !== null ? <Alert tone="success" title={notice} /> : null}</div>

      <section className="stock-section" aria-labelledby="stock-alerts-title">
        <h2 id="stock-alerts-title" className="text-xl font-semibold">Avisos de stock bajo</h2>
        {stock.isLoading ? (
          <p className="stock-section-state" role="status">Revisando tus avisos…</p>
        ) : stock.loadError === null && stock.alerts.length === 0 ? (
          <p className="stock-section-state stock-section-state-clear">
            <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" />
            <span>No tenés avisos de stock bajo. Si configurás un umbral, te avisamos cuando queden pocas tomas.</span>
          </p>
        ) : (
          <div className="mt-4">
            <StockAlerts alerts={stock.alerts} loadError={stock.loadError} onRetry={stock.reload} onUpdate={openUpdate} />
          </div>
        )}
      </section>

      <section className="stock-section" aria-labelledby="stock-list-title">
        <div className="stock-list-heading">
          <h2 id="stock-list-title" ref={listHeadingRef} tabIndex={-1} className="text-xl font-semibold">Cantidad disponible por medicamento</h2>
          {!isLoading && loadError === null && medications.length > 0 ? (
            <p className="text-sm text-muted">
              {countLabel(medications.length, 'medicamento', 'medicamentos')}
              {stock.alerts.length > 0 ? ` · ${stock.alerts.length} con stock bajo` : ''}
              {uninformed > 0 ? ` · ${uninformed} sin cantidad informada` : ''}
            </p>
          ) : null}
        </div>

        {isLoading ? (
          <div className="medication-state" role="status"><p>Cargando tus medicamentos…</p></div>
        ) : loadError !== null ? (
          <div className="medication-state flex flex-col items-start gap-4">
            <Alert tone="error" title="No pudimos cargar tus medicamentos"><p>{loadError}</p></Alert>
            <Button appearance="brand" variant="secondary" onClick={() => { listHeadingRef.current?.focus(); reload(); }}>Reintentar</Button>
          </div>
        ) : medications.length === 0 ? (
          <div className="medication-state">
            <span className="medication-empty-icon"><Pill size={24} aria-hidden="true" /></span>
            <h3 className="mt-4 text-lg font-semibold">Todavía no registraste medicamentos</h3>
            <p className="mt-2 text-muted">Agregalos desde Medicamentos; después podés indicar cuántas unidades tenés.</p>
            <Button asChild appearance="brand" className="mt-5"><Link to="/medicamentos">Ir a Medicamentos</Link></Button>
          </div>
        ) : (
          <ul className="stock-list" aria-label="Stock de tus medicamentos">
            {ordered.map((medication) => (
              <StockItem
                key={medication.id}
                medication={medication}
                alert={alertsByMedication.get(medication.id)}
                inActiveTreatment={activeMedicationIds === null ? null : activeMedicationIds.has(medication.id)}
                isEditing={editingId === medication.id}
                focusRequest={focusRequests[medication.id] ?? 0}
                onEdit={() => startEditing(medication.id)}
                onCancel={() => cancelEditing(medication.id)}
                onSave={(changes) => save(medication, changes)}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="stock-help" aria-labelledby="stock-help-title">
        <Info size={22} aria-hidden="true" className="shrink-0" />
        <div>
          <h2 id="stock-help-title" className="font-semibold">Cómo funciona</h2>
          <ul className="stock-help-list">
            <li>La cantidad disponible son las unidades que tenés ahora; no es la cantidad indicada para cada toma.</li>
            <li>El umbral se cuenta en tomas: con varios tratamientos activos del mismo medicamento se usa la toma más grande.</li>
            <li>Los avisos solo informan: no compran nada ni cambian tu stock. La reposición la gestionás vos.</li>
          </ul>
          <p className="mt-3 text-sm">
            <Package size={16} aria-hidden="true" className="mr-1 inline align-[-3px]" />
            Para agregar o quitar medicamentos, entrá a <Link to="/medicamentos" className="history-text-link min-h-0">Medicamentos</Link>.
          </p>
        </div>
      </section>

      <footer className="agenda-footer"><p>MediTrace no realiza diagnósticos ni ajusta dosis. Consultá a tu profesional de salud.</p></footer>
    </main>
  );
}
