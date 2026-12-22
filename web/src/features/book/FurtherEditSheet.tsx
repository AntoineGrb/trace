import type { FurtherDto, RelatedConceptDto } from '@trace/shared';
import { useState } from 'react';
import { useUpdateFurther } from '../../api/further';
import { Button } from '../../components/Button';
import forms from '../../components/forms.module.css';
import { IconButton } from '../../components/IconButton';
import { IconClose, IconPlus } from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import { Sheet } from '../../components/Sheet';
import { pad2 } from '../../lib/format';
import styles from './BookMenu.module.css';

type Content = NonNullable<FurtherDto['content']>;

type Props = { bookId: number; content: Content; onClose: () => void };

/** Modification à la main de « Plus loin » (menu « … » de la fiche). */
export function FurtherEditSheet({ bookId, content, onClose }: Props) {
  const update = useUpdateFurther(bookId);
  const [headline, setHeadline] = useState(content.headline);
  const [context, setContext] = useState(content.context);
  const [concepts, setConcepts] = useState<RelatedConceptDto[]>(content.relatedConcepts);
  const [critiques, setCritiques] = useState(content.critiques);
  const [questions, setQuestions] = useState(content.questions);

  const clean = (list: string[]) => list.map((item) => item.trim()).filter(Boolean);
  const cleanConcepts = concepts
    .map((concept) => ({ name: concept.name.trim(), description: concept.description.trim() }))
    .filter((concept) => concept.name || concept.description);
  const conceptsValid = cleanConcepts.every((concept) => concept.name && concept.description);
  const valid = headline.trim() !== '' && context.trim() !== '' && conceptsValid;

  const save = () => {
    if (!valid) return;
    update.mutate(
      {
        headline: headline.trim(),
        context: context.trim(),
        relatedConcepts: cleanConcepts,
        critiques: clean(critiques),
        questions: clean(questions),
      },
      { onSuccess: onClose },
    );
  };

  return (
    <Sheet
      open
      full
      onClose={onClose}
      title="Modifier Plus loin"
      footer={
        <Button block disabled={!valid} loading={update.isPending} onClick={save}>
          Enregistrer
        </Button>
      }
    >
      <div className={forms.form}>
        <p className={forms.warning}>Si tu le régénères ensuite, tes modifications seront remplacées.</p>

        <label className={forms.field}>
          <MonoLabel>Repère</MonoLabel>
          <input
            className={forms.input}
            value={headline}
            maxLength={40}
            aria-invalid={headline.trim() === ''}
            onChange={(event) => setHeadline(event.target.value)}
          />
          <span className={forms.hint}>Une année, un lieu, un courant : affiché en très grand.</span>
        </label>

        <label className={forms.field}>
          <MonoLabel>Contexte</MonoLabel>
          <textarea
            className={forms.textarea}
            rows={5}
            value={context}
            aria-invalid={context.trim() === ''}
            onChange={(event) => setContext(event.target.value)}
          />
        </label>

        <div className={forms.field}>
          <MonoLabel>Concepts liés</MonoLabel>
          <ol className={styles.ideas}>
            {concepts.map((concept, index) => {
              const set = (patch: Partial<RelatedConceptDto>) =>
                setConcepts(concepts.map((c, i) => (i === index ? { ...c, ...patch } : c)));
              const incomplete = (concept.name.trim() === '') !== (concept.description.trim() === '');
              return (
                <li key={index} className={styles.idea}>
                  <span className={styles.ideaNumber}>{pad2(index + 1)}</span>
                  <div className={forms.field}>
                    <input
                      className={forms.input}
                      value={concept.name}
                      maxLength={100}
                      placeholder="Nom"
                      aria-label={`Nom du concept ${index + 1}`}
                      aria-invalid={incomplete && concept.name.trim() === ''}
                      onChange={(event) => set({ name: event.target.value })}
                    />
                    <textarea
                      className={`${forms.textarea} ${styles.ideaInput}`}
                      rows={2}
                      value={concept.description}
                      placeholder="Description"
                      aria-label={`Description du concept ${index + 1}`}
                      aria-invalid={incomplete && concept.description.trim() === ''}
                      onChange={(event) => set({ description: event.target.value })}
                    />
                  </div>
                  <IconButton
                    label={`Retirer le concept ${index + 1}`}
                    className={styles.remove}
                    onClick={() => setConcepts(concepts.filter((_, i) => i !== index))}
                  >
                    <IconClose size={18} />
                  </IconButton>
                </li>
              );
            })}
          </ol>
          {concepts.length < 12 && (
            <Button
              variant="outline"
              size="md"
              icon={<IconPlus />}
              onClick={() => setConcepts([...concepts, { name: '', description: '' }])}
            >
              Ajouter un concept
            </Button>
          )}
        </div>

        <TextListField
          label="Critiques"
          itemLabel="la critique"
          addLabel="Ajouter une critique"
          items={critiques}
          onChange={setCritiques}
        />
        <TextListField
          label="À méditer"
          itemLabel="la question"
          addLabel="Ajouter une question"
          items={questions}
          onChange={setQuestions}
        />

        {update.isError && (
          <p className={forms.error} role="alert">
            {update.error.message}
          </p>
        )}
      </div>
    </Sheet>
  );
}

function TextListField({
  label,
  itemLabel,
  addLabel,
  items,
  onChange,
}: {
  label: string;
  itemLabel: string;
  addLabel: string;
  items: string[];
  onChange: (items: string[]) => void;
}) {
  return (
    <div className={forms.field}>
      <MonoLabel>{label}</MonoLabel>
      <ol className={styles.ideas}>
        {items.map((item, index) => (
          <li key={index} className={styles.idea}>
            <span className={styles.ideaNumber}>{pad2(index + 1)}</span>
            <textarea
              className={`${forms.textarea} ${styles.ideaInput}`}
              rows={2}
              value={item}
              aria-label={`${label} ${index + 1}`}
              onChange={(event) => onChange(items.map((v, i) => (i === index ? event.target.value : v)))}
            />
            <IconButton
              label={`Retirer ${itemLabel} ${index + 1}`}
              className={styles.remove}
              onClick={() => onChange(items.filter((_, i) => i !== index))}
            >
              <IconClose size={18} />
            </IconButton>
          </li>
        ))}
      </ol>
      {items.length < 10 && (
        <Button variant="outline" size="md" icon={<IconPlus />} onClick={() => onChange([...items, ''])}>
          {addLabel}
        </Button>
      )}
    </div>
  );
}
