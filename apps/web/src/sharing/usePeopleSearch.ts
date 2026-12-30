import type { SuggestedPeople } from '@folio/protocol';
import { useEffect, useState } from 'react';
import { peopleApi } from '../data/api';

/** Long enough to skip the letters in between, short enough not to be noticed. */
const PAUSE_MS = 200;

export interface PeopleSearch extends SuggestedPeople {
  /** False while an answer to what was typed last is on its way. */
  isDone: boolean;
}

/**
 * Suggestions for what is typed. The question without a text comes first: it answers with people
 * from Folio, and has Google prepare the contacts.
 */
export function usePeopleSearch(query: string): PeopleSearch {
  const [answer, setAnswer] = useState<SuggestedPeople>({ people: [], googleContacts: 'off' });
  const [answered, setAnswered] = useState<string | null>(null);
  const text = query.trim();

  useEffect(() => {
    let left = false;
    const timer = setTimeout(
      () => {
        peopleApi.search(text).then(
          (found) => {
            if (left) return;
            setAnswer(found);
            setAnswered(text);
          },
          // Typing the whole address works without suggestions.
          () => !left && setAnswered(text),
        );
      },
      text ? PAUSE_MS : 0,
    );
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [text]);

  return { ...answer, isDone: answered === text };
}
