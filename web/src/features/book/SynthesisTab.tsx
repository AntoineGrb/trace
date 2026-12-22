import type { SynthesisResponse } from '@trace/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import { Card } from '../../components/Card';
import { Mark } from '../../components/Mark';
import { MonoLabel } from '../../components/MonoLabel';
import { Spinner } from '../../components/Spinner';
import { formatDayMonth, pad2, splitMarked } from '../../lib/format';
import styles from './SynthesisTab.module.css';

/** Onglet Synthèse (6a) : résumé, expression-clé surlignée, idées clés numérotées. */
export function SynthesisTab({ query }: { query: UseQueryResult<SynthesisResponse> }) {
  if (query.isPending) {
    return (
      <div className={styles.loading}>
        <Spinner size={24} label="Chargement de la synthèse" />
      </div>
    );
  }
  if (query.isError) return <p className={styles.error}>{query.error.message}</p>;

  const { synthesis, updating } = query.data;
  if (!synthesis) {
    return (
      <Card>
        <p className={styles.muted}>
          {updating
            ? 'La synthèse est en cours de rédaction…'
            : 'La synthèse apparaîtra après ta première session.'}
        </p>
      </Card>
    );
  }

  return (
    <article>
      <MonoLabel className={styles.label}>En bref · mis à jour le {formatDayMonth(synthesis.generatedAt)}</MonoLabel>
      <p className={styles.summary}>
        {splitMarked(synthesis.summary).map((part, index) =>
          part.marked ? <Mark key={index}>{part.text}</Mark> : <span key={index}>{part.text}</span>,
        )}
      </p>
      <ol className={styles.ideas}>
        {synthesis.keyIdeas.map((idea, index) => (
          <li key={index} className={styles.idea}>
            <span className={styles.ideaNumber}>{pad2(index + 1)}</span>
            <span>{idea}</span>
          </li>
        ))}
      </ol>
    </article>
  );
}
