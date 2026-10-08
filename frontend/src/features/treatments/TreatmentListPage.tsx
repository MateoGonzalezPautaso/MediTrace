import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useTreatments } from '../../hooks/useTreatments';
import type { TreatmentDetail } from '../../types/treatment';
import { TreatmentCard } from './TreatmentCard';

function TreatmentSection({
  id,
  title,
  items,
  emptyTitle,
}: {
  id: string;
  title: string;
  items: TreatmentDetail[];
  emptyTitle: string;
}) {
  return (
    <section aria-labelledby={id} className="mt-8">
      <h2 id={id} className="mb-4 text-xl font-semibold text-slate-900">
        {title} ({items.length})
      </h2>
      {items.length === 0 ? (
        <Alert tone="info" title={emptyTitle} />
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((treatment) => (
            <TreatmentCard key={treatment.id} treatment={treatment} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function TreatmentListPage() {
  const { treatments, isLoading, loadError, reload } = useTreatments();
  const active = treatments.filter((item) => item.status === 'active');
  const finished = treatments.filter((item) => item.status === 'finished');

  return (
    <main id="contenido-principal" className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-slate-900">Mis tratamientos</h1>
        <Button asChild>
          <Link to="/tratamientos/nuevo">Crear tratamiento</Link>
        </Button>
      </div>
      <p className="mt-2 text-slate-700">
        Todos tus tratamientos en un solo lugar, separados entre activos y finalizados.
      </p>

      {isLoading ? (
        <p aria-live="polite" className="mt-8 text-slate-700">
          Cargando tus tratamientos…
        </p>
      ) : loadError !== null ? (
        <div className="mt-8 flex flex-col items-start gap-4">
          <Alert tone="error" title="No pudimos cargar tus tratamientos">
            <p>{loadError}</p>
          </Alert>
          <Button type="button" variant="secondary" onClick={reload}>
            Reintentar
          </Button>
        </div>
      ) : treatments.length === 0 ? (
        <div className="mt-8">
          <Alert tone="info" title="Todavía no tenés tratamientos">
            <p>Creá el primero para verlo acá.</p>
          </Alert>
        </div>
      ) : (
        <>
          <TreatmentSection
            id="activos-titulo"
            title="Tratamientos activos"
            items={active}
            emptyTitle="No tenés tratamientos activos."
          />
          <TreatmentSection
            id="finalizados-titulo"
            title="Tratamientos finalizados"
            items={finished}
            emptyTitle="No tenés tratamientos finalizados."
          />
        </>
      )}
    </main>
  );
}