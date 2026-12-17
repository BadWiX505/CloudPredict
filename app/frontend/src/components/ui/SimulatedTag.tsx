import { FlaskConical } from 'lucide-react';
import { Badge } from './Badge';

/** Étiquette rappelant que les données ou décisions affichées sont simulées. */
export function SimulatedTag({ label = 'Données simulées' }: { label?: string }) {
  return (
    <Badge tone="cyan" icon={<FlaskConical aria-hidden="true" className="size-3" />}>
      {label}
    </Badge>
  );
}
