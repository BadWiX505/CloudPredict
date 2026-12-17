import { Link } from 'react-router-dom';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/StateViews';

export function NotFoundPage() {
  return (
    <>
      <PageHeader title="Page introuvable" />
      <EmptyState
        title="Cette adresse ne correspond à aucune page"
        action={
          <Link to="/" className="text-sm font-medium text-blue-700 hover:underline dark:text-blue-300">
            Retour à l'Overview
          </Link>
        }
      />
    </>
  );
}
