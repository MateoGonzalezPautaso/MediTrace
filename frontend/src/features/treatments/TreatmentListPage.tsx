import { ClipboardList, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useMissingSchedules } from '../../hooks/useMissingSchedules';
import { useTreatments } from '../../hooks/useTreatments';
import type { TreatmentStatus } from '../../types/treatment';
import { TreatmentCard } from './TreatmentCard';
import { TreatmentDetailPanel } from './TreatmentDetailPanel';

export function TreatmentListPage() {
  const { treatments, isLoading, loadError, reload } = useTreatments();
  const missingSchedules = useMissingSchedules(treatments);
  const [filter, setFilter] = useState<TreatmentStatus>('active');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const active = treatments.filter((item) => item.status === 'active');
  const finished = treatments.filter((item) => item.status === 'finished');
  const visible = filter === 'active' ? active : finished;
  const selected = visible.find((item) => item.id === selectedId) ?? visible[0];
  const sectionTitle = filter === 'active' ? 'Tratamientos activos' : 'Tratamientos finalizados';

  function changeFilter(value: TreatmentStatus) {
    setFilter(value);
    setSelectedId(null);
  }

  function selectTreatment(id: number) {
    setSelectedId(id);
    if (selected?.id === id) document.getElementById('treatment-detail-title')?.focus();
  }

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content treatment-page focus:outline-none">
      <div className="agenda-page-heading">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Tus tratamientos</h1>
          <p className="mt-2 text-muted">Indicaciones que cargaste vos. Consultá tus tratamientos activos y los que finalizaron.</p>
        </div>
        <Button appearance="brand" asChild>
          <Link to="/tratamientos/nuevo"><Plus size={23} aria-hidden="true" />Nuevo tratamiento</Link>
        </Button>
      </div>

      {isLoading ? (
        <p role="status" className="mt-8 text-muted">Cargando tus tratamientos…</p>
      ) : loadError !== null ? (
        <div className="mt-8 flex flex-col items-start gap-4" role="alert">
          <Alert tone="error" title="No pudimos cargar tus tratamientos"><p>{loadError}</p></Alert>
          <Button appearance="brand" variant="secondary" onClick={reload}>Reintentar</Button>
        </div>
      ) : treatments.length === 0 ? (
        <section className="treatment-empty mt-8" aria-labelledby="treatment-empty-title">
          <ClipboardList size={32} className="text-focus" aria-hidden="true" />
          <h2 id="treatment-empty-title" className="mt-4 text-xl font-semibold">Todavía no tenés tratamientos</h2>
          <p className="mt-2 text-muted">Creá el primero para verlo acá, con la cantidad, frecuencia y duración que te indicaron.</p>
        </section>
      ) : (
        <>
          <div className="treatment-filters" role="group" aria-label="Filtrar tratamientos">
            <Button appearance="brand" className="transition-none" variant={filter === 'active' ? 'primary' : 'secondary'} aria-pressed={filter === 'active'} aria-controls="treatment-results" onClick={() => changeFilter('active')}>Activos · {active.length}</Button>
            <Button appearance="brand" className="transition-none" variant={filter === 'finished' ? 'primary' : 'secondary'} aria-pressed={filter === 'finished'} aria-controls="treatment-results" onClick={() => changeFilter('finished')}>Finalizados · {finished.length}</Button>
          </div>
          <p className="sr-only" role="status">{sectionTitle}: {visible.length}</p>
          <section id="treatment-results" aria-labelledby="treatment-results-title">
            <h2 id="treatment-results-title" className="sr-only">{sectionTitle} ({visible.length})</h2>
            {visible.length === 0 ? (
              <div className="treatment-empty"><p>No tenés {filter === 'active' ? 'tratamientos activos' : 'tratamientos finalizados'}.</p></div>
            ) : (
              <ul className="treatment-list" role="list">
                {visible.map((treatment, index) => (
                  <li key={treatment.id} className="treatment-list-item">
                    <TreatmentCard treatment={treatment} selected={selected?.id === treatment.id} row={index + 1}
                      missingSchedule={missingSchedules.has(treatment.id)} onSelect={() => selectTreatment(treatment.id)} />
                    {selected?.id === treatment.id ? <TreatmentDetailPanel key={treatment.id} treatment={treatment} rowCount={visible.length} focusOnOpen={selectedId === treatment.id} /> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      <footer className="agenda-footer">
        <p>MediTrace no realiza diagnósticos ni ajusta dosis. Consultá a tu profesional de salud.</p>
        <p className="mt-1">Los registros son autorreportes: no verifican la ingesta. MediTrace no sustituye la consulta profesional ni los canales de urgencia.</p>
      </footer>
    </main>
  );
}
