'use client';

import { useRef, useState } from 'react';
import type { ZodType } from 'zod';

import { uiMessage, type MessageKey, type UiMessage } from '../i18n/ui-message';
import { readResource, ResourceFailure, saveFailure } from './resource';

export function useVersionedResource<T extends { version: number }, C extends Partial<T>>(
  initial: T,
  path: string,
  schema: ZodType<T>,
  body: (baseVersion: number, changes: C) => object,
  onSaved: (value: T) => void,
  savedMetadataMatches: (value: T, changes: Partial<T>) => boolean = () => true,
) {
  const [saved, setSaved] = useState(initial);
  const [conflict, setConflict] = useState<T | null>(null);
  const [error, setError] = useState<UiMessage | null>(null);
  const [expired, setExpired] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<MessageKey | null>(null);
  const proposal = useRef<C | null>(null);
  const locked = useRef(false);
  const matches = (current: T, changes: Partial<T>) =>
    savedMetadataMatches(current, changes) &&
    Object.keys(changes).every((key) => {
      const field = key as keyof T;
      return current[field] === changes[field];
    });
  const accept = (value: T) => {
    setSaved(value);
    setConflict(null);
    setError(null);
    setExpired(false);
    setStatus('settings.status.saved');
    onSaved(value);
  };
  const submit = async (changes: C, baseVersion = saved.version) => {
    if (locked.current) return;
    locked.current = true;
    proposal.current = changes;
    setSaving(true);
    setError(null);
    setStatus(null);
    try {
      let response: Response;
      try {
        response = await fetch(path, {
          method: 'PATCH',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body(baseVersion, changes)),
        });
      } catch (error) {
        // A lost response may have committed. Compare only the proposed fields.
        const current = await readResource(path, schema);
        if (matches(current, changes)) {
          accept(current);
          return;
        }
        setConflict(current);
        throw error;
      }
      if (response.status === 409) {
        const result: unknown = await response.json();
        if (!result || typeof result !== 'object' || !('current' in result))
          throw new ResourceFailure(uiMessage('settings.error.conflictUnreadable'));
        const current = schema.parse(result.current);
        if (matches(current, changes)) accept(current);
        else setConflict(current);
      } else if (!response.ok) {
        throw await saveFailure(response);
      } else {
        accept(schema.parse(await response.json()));
      }
    } catch (error) {
      setExpired(error instanceof ResourceFailure && error.expired);
      setError(
        error instanceof ResourceFailure
          ? error.uiMessage
          : uiMessage('settings.error.unconfirmed'),
      );
    } finally {
      locked.current = false;
      setSaving(false);
    }
  };
  return {
    saved,
    conflict,
    error,
    expired,
    saving,
    status,
    submit,
    edited: () => setStatus(null),
    useCurrent: () => {
      if (conflict) {
        accept(conflict);
        setStatus('settings.status.currentLoaded');
      }
    },
    apply: () => {
      if (conflict && proposal.current) return submit(proposal.current, conflict.version);
    },
  };
}
