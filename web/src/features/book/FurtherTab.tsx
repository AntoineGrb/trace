import type { FurtherDto, FurtherResponse } from '@trace/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import { isFurtherRunning, useGenerateFurther } from '../../api/further';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ConfirmSheet } from '../../components/ConfirmSheet';
import { IconButton } from '../../components/IconButton';
import { IconRetry, IconSparkle } from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import { Spinner } from '../../components/Spinner';
import { formatDayMonth } from '../../lib/format';
import styles from './FurtherTab.module.css';

type Props = { bookId: number; query: UseQueryResult<FurtherResponse> };

/** Onglet Plus loin (6c) : contexte, concepts liés, critiques, questions à méditer. Généré à la demande. */
export function FurtherTab({ bookId, query }: Props) {
  const generate = useGenerateFurther(bookId);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  if (query.isPending) {
    return (
      <div className={styles.loading}>
        <Spinner size={24} label="Chargement" />
      </div>
    );
  }
  if (query.isError) return <p className={styles.error}>{query.error.message}</p>;

  const further = query.data.further;
  const running = isFurtherRunning(further) || generate.isPending;
  const start = () => generate.mutate();

  if (!further) {
    return (
      <Card className={styles.intro}>
        <span className={styles.introIcon}>
          <IconSparkle size={26} />
        </span>
        <p className={styles.introTitle}>Pour aller plus loin</p>
        <p className={styles.muted}>
          Le contexte du livre, des concepts liés, les critiques qu’on lui adresse et des questions à méditer.
          L’IA les rédige à partir de ta synthèse et de ses propres connaissances : à recouper, surtout pour un
          livre peu connu.
        </p>
        <Button icon={<IconSparkle />} loading={generate.isPending} onClick={start}>
          Générer
        </Button>
        {generate.isError && <p className={styles.error}>{generate.error.message}</p>}
      </Card>
    );
  }

  const regenerate = () => {
    if (further.userEdited) setConfirmRegenerate(true);
    else start();
  };

  return (
    <>
      <div className={styles.banner}>
        <MonoLabel tone="ai" className={styles.bannerLabel}>
          <IconSparkle size={18} />
          Rédigé par l’IA · à recouper
        </MonoLabel>
        <IconButton label="Régénérer" className={styles.regenerate} disabled={running} onClick={regenerate}>
          <IconRetry size={20} />
        </IconButton>
      </div>

      {generate.isError && <p className={styles.error}>{generate.error.message}</p>}

      {running ? (
        <Skeletons />
      ) : (
        further.status === 'error' && (
          <div className={styles.failure} role="alert">
            <p>{further.error ?? 'La génération a échoué.'}</p>
            <Button variant="outline" size="md" icon={<IconRetry />} onClick={start}>
              Réessayer
            </Button>
          </div>
        )
      )}

      {!running && further.content && <Content further={further} content={further.content} />}

      <ConfirmSheet
        open={confirmRegenerate}
        title="Régénérer ce contenu ?"
        confirmLabel="Régénérer"
        onConfirm={() => {
          setConfirmRegenerate(false);
          start();
        }}
        onCancel={() => setConfirmRegenerate(false)}
      >
        Tu l’as modifié à la main : une nouvelle version rédigée par l’IA remplacera tes modifications.
      </ConfirmSheet>
    </>
  );
}

function Skeletons() {
  return (
    <div className={styles.skeletons} role="status">
      <p className={styles.running}>
        <span className={styles.runningDot} />
        L’IA rédige le contexte, les concepts et les questions…
      </p>
      <div className={`${styles.skeleton} ${styles.skeletonContext}`} />
      <div className={styles.conceptsSkeleton}>
        <div className={`${styles.skeleton} ${styles.skeletonConcept}`} />
        <div className={`${styles.skeleton} ${styles.skeletonConcept}`} />
      </div>
      <div className={`${styles.skeleton} ${styles.skeletonQuestion}`} />
    </div>
  );
}

function Content({ further, content }: { further: FurtherDto; content: NonNullable<FurtherDto['content']> }) {
  const concepts = content.relatedConcepts;
  return (
    <article className={styles.content}>
      <section className={styles.context}>
        <MonoLabel tone="ai">Contexte</MonoLabel>
        {content.headline && (
          // Une année s'affiche en très grand ; un mot plus long, un peu moins, pour ne pas être coupé.
          <p
            className={[
              styles.headline,
              content.headline.length > 7 && styles.headlineLong,
              content.headline.length > 12 && styles.headlineXLong,
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {content.headline}
          </p>
        )}
        <p className={styles.contextText}>{content.context}</p>
      </section>

      {concepts.length > 0 && (
        <section>
          <MonoLabel className={styles.sectionLabel}>Concepts liés</MonoLabel>
          <ul className={styles.concepts}>
            {concepts.map((concept, index) => {
              // Une carte seule en fin de liste passe en pleine largeur.
              const wide = concepts.length % 2 === 1 && index === concepts.length - 1;
              return (
                <li key={index} className={[styles.tile, wide && styles.wide].filter(Boolean).join(' ')}>
                  <h3 className={styles.tileTitle}>{concept.name}</h3>
                  <p className={styles.tileText}>{concept.description}</p>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {content.critiques.length > 0 && (
        <section>
          <MonoLabel className={styles.sectionLabel}>Critiques</MonoLabel>
          <ul className={styles.stack}>
            {content.critiques.map((critique, index) => (
              <li key={index} className={`${styles.tile} ${styles.critique}`}>
                {critique}
              </li>
            ))}
          </ul>
        </section>
      )}

      {content.questions.length > 0 && (
        <section>
          <MonoLabel className={styles.sectionLabel}>À méditer</MonoLabel>
          <ul className={styles.stack}>
            {content.questions.map((question, index) => (
              <li key={index} className={[styles.question, index === 0 && styles.questionFirst].filter(Boolean).join(' ')}>
                {question}
              </li>
            ))}
          </ul>
        </section>
      )}

      {further.generatedAt !== null && (
        <p className={styles.footnote}>
          Généré le {formatDayMonth(further.generatedAt)}
          {further.userEdited && ' · modifié à la main'}
        </p>
      )}
    </article>
  );
}
