import { BookOpen, PenLine, Pill, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { KeyboardEvent } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useActiveMedicationIds } from '../../hooks/useActiveMedicationIds';
import { useMedications } from '../../hooks/useMedications';
import type { Medication, MedicationPayload } from '../../types/medication';
import { CatalogSearch } from './CatalogSearch';
import { ManualMedicationDialog } from './ManualMedicationDialog';
import { MedicationItem } from './MedicationItem';
import { useStockAlerts } from '../../hooks/useStockAlerts';
import { StockAlerts } from './StockAlerts';

type MedicationView = 'catalog' | 'personal';

const NO_IDS: ReadonlySet<number> = new Set();

export function MedicationsPage() {
  const { medications, isLoading, loadError, reload, createMedication, addFromCatalog, updateMedication, removeMedication } = useMedications();
  const { alerts: stockAlerts, loadError: stockAlertsError, reload: reloadStockAlerts } = useStockAlerts();

  const [view, setView] = useState<MedicationView>('catalog');
  const [notice, setNotice] = useState<string | null>(null);
  const [manualName, setManualName] = useState<string | null>(null);
  const [catalogBusy, setCatalogBusy] = useState(false);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const catalogTabRef = useRef<HTMLButtonElement>(null);
  const personalTabRef = useRef<HTMLButtonElement>(null);
  const focusList = useRef(false);
  const focusCatalog = useRef(false);
  // Medications of active treatments can't be deleted: say so before asking to confirm.
  // Without the list, the API still refuses and the item shows its answer.
  const activeMedicationIds = useActiveMedicationIds() ?? NO_IDS;

  useEffect(() => {
    if (focusList.current && view === 'personal' && manualName === null) {
      focusList.current = false;
      listHeadingRef.current?.focus();
    }
    if (focusCatalog.current && view === 'catalog') {
      focusCatalog.current = false;
      document.getElementById('medication-catalog-panel')?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
    }
  }, [view, manualName]);

  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>, current: MedicationView) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 'catalog' : event.key === 'End' ? 'personal' : current === 'catalog' ? 'personal' : 'catalog';
    setView(next);
    (next === 'catalog' ? catalogTabRef : personalTabRef).current?.focus();
  }

  async function handleCreate(payload: MedicationPayload): Promise<void> {
    setNotice(null);
    const created = await createMedication(payload);
    reloadStockAlerts();
    setNotice(`Se agregó «${created.name}» a tus medicamentos.`);
    focusList.current = true;
    setView('personal');
    setManualName(null);
  }

  async function handleUpdate(id: number, payload: Partial<MedicationPayload>): Promise<void> {
    setNotice(null);
    const updated = await updateMedication(id, payload);
    reloadStockAlerts();
    setNotice(`Se guardaron los cambios de «${updated.name}».`);
  }

  async function handleDelete(medication: Medication): Promise<void> {
    setNotice(null);
    await removeMedication(medication.id);
    reloadStockAlerts();
    setNotice(`Se eliminó «${medication.name}».`);
    listHeadingRef.current?.focus();
  }

  function handleViewAlert(medicationId: number) {
    setView('personal');
    window.setTimeout(() => {
      const item = document.querySelector<HTMLElement>(`[data-medication-id="${medicationId}"]`);
      item?.scrollIntoView({ block: 'center' });
      item?.querySelector<HTMLButtonElement>('[data-action="edit"]')?.focus();
    }, 0);
  }

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content medication-page focus:outline-none">
      <div className="medication-page-heading">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Medicamentos</h1>
          <p className="mt-3 max-w-2xl text-muted">Consultá el catálogo argentino y guardá los medicamentos que querés usar en tus tratamientos. También podés indicar cuántas unidades tenés disponibles.</p>
          <p className="mt-2 max-w-2xl text-muted">Para ver cuánto te queda de cada uno y los avisos de stock bajo, entrá a <Link to="/stock" className="history-text-link min-h-0">Stock y reposición</Link>.</p>
        </div>
        <Button appearance="brand" variant="secondary" disabled={catalogBusy} onClick={() => setManualName('')}>
          <PenLine className="size-4 shrink-0" aria-hidden="true" />Cargar manualmente
        </Button>
      </div>
      <div aria-live="polite" className="medication-notice">{notice !== null ? <Alert tone="success" title={notice} /> : null}</div>
      <StockAlerts alerts={stockAlerts} loadError={stockAlertsError} onRetry={reloadStockAlerts} onView={handleViewAlert} />
      <div role="tablist" aria-label="Vistas de medicamentos" className="medication-tabs">
        <button ref={catalogTabRef} type="button" role="tab" id="medication-catalog-tab" aria-controls="medication-catalog-panel"
          aria-selected={view === 'catalog'} tabIndex={view === 'catalog' ? 0 : -1} disabled={catalogBusy}
          onClick={() => setView('catalog')} onKeyDown={(event) => handleTabKey(event, 'catalog')}>
          <BookOpen size={20} aria-hidden="true" />Catálogo argentino
        </button>
        <button ref={personalTabRef} type="button" role="tab" id="medication-personal-tab" aria-controls="medication-personal-panel"
          aria-selected={view === 'personal'} tabIndex={view === 'personal' ? 0 : -1} disabled={catalogBusy}
          onClick={() => setView('personal')} onKeyDown={(event) => handleTabKey(event, 'personal')}>
          <Pill size={20} aria-hidden="true" />Mi lista
          {!isLoading && loadError === null ? <span className="medication-tab-count" aria-label={`${medications.length} medicamentos`}>{medications.length}</span> : null}
        </button>
      </div>
      <section role="tabpanel" id="medication-catalog-panel" aria-labelledby="medication-catalog-tab" hidden={view !== 'catalog'} className="medication-tab-panel">
        <CatalogSearch presentation="workspace" actionLabel="Agregar a mi lista" onBusyChange={setCatalogBusy}
          onManualCreate={setManualName}
          selectedIds={medications.flatMap((item) => item.catalog_medication_id ? [item.catalog_medication_id] : [])}
          onSelect={async (item) => { setNotice(null); await addFromCatalog(item.id); }} />
      </section>
      <section role="tabpanel" id="medication-personal-panel" aria-labelledby="medication-personal-tab" hidden={view !== 'personal'} className="medication-tab-panel">
        <h2 ref={listHeadingRef} tabIndex={-1} className="text-xl font-semibold">Medicamentos registrados</h2>
        <p className="medication-list-description">Los que elegiste del catálogo y los que cargaste manualmente.</p>
        {isLoading ? <div className="medication-state" role="status"><p>Cargando tus medicamentos…</p></div>
          : loadError !== null ? <div className="medication-state flex flex-col items-start gap-4">
            <Alert tone="error" title="No pudimos cargar tus medicamentos"><p>{loadError}</p></Alert>
            <Button appearance="brand" variant="secondary" onClick={() => { listHeadingRef.current?.focus(); reload(); }}>Reintentar</Button>
          </div>
            : medications.length === 0 ? <div className="medication-state">
              <span className="medication-empty-icon"><Pill size={24} aria-hidden="true" /></span>
              <h3 className="mt-4 text-lg font-semibold">Todavía no registraste medicamentos</h3>
              <p className="mt-2 text-muted">Buscá tu presentación en el catálogo o copiá los datos del envase con la carga manual.</p>
              <Button appearance="brand" className="mt-5" onClick={() => { focusCatalog.current = true; setView('catalog'); }}>
                <Search size={18} aria-hidden="true" />Buscar en el catálogo
              </Button>
            </div>
              : <ul className="medication-list" aria-label="Mi lista de medicamentos">
                {medications.map((medication) => <MedicationItem key={medication.id} medication={medication} onUpdate={handleUpdate} onDelete={handleDelete}
                  inActiveTreatment={activeMedicationIds.has(medication.id)}
                  lowStock={stockAlerts.find((alert) => alert.medication_id === medication.id)} />)}
              </ul>}
      </section>
      {manualName !== null ? <ManualMedicationDialog initialName={manualName} onSubmit={handleCreate} onDismiss={() => setManualName(null)} /> : null}
      <footer className="agenda-footer"><p>MediTrace no realiza diagnósticos ni ajusta dosis. Consultá a tu profesional de salud.</p></footer>
    </main>
  );
}
