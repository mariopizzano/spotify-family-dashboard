import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { apiPatch, apiPost } from "../../../api/client";
import { Button, Field, Input, Modal, useToast } from "../../../components/ui";
import { toDateInputValue } from "../../../lib/format";
import type { Member } from "../../../types";
import { errorMessage } from "../lib";

interface MemberFormState {
  name: string;
  email: string;
  spotifyName: string;
  joinedAt: string;
}

const EMPTY_FORM: MemberFormState = {
  name: "",
  email: "",
  spotifyName: "",
  joinedAt: "",
};

export function MemberFormModal({
  open,
  onClose,
  member,
}: {
  open: boolean;
  onClose: () => void;
  member?: Member | null;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState<MemberFormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof MemberFormState, string>>>({});
  const editing = Boolean(member);

  useEffect(() => {
    if (!open) {
      return;
    }
    setErrors({});
    if (member) {
      setForm({
        name: member.name,
        email: member.email,
        spotifyName: member.spotifyName ?? "",
        joinedAt: toDateInputValue(member.joinedAt),
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [open, member]);

  const mutation = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        email: form.email.trim(),
        spotifyName: form.spotifyName.trim() || undefined,
        joinedAt: form.joinedAt || undefined,
      };

      if (member) {
        return apiPatch<{ member: Member }>(`/members/${member.id}`, payload);
      }
      return apiPost<{ member: Member; inviteSent: boolean }>("/members", payload);
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["members"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      if (member) {
        toast.success("Membro aggiornato.");
      } else if ("inviteSent" in result && result.inviteSent) {
        toast.success("Membro creato e invito inviato.");
      } else {
        toast.success("Membro creato. Invito non inviato: controlla il registro email.");
      }
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const update = (key: keyof MemberFormState, value: string) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const nextErrors: Partial<Record<keyof MemberFormState, string>> = {};
    if (!form.name.trim()) {
      nextErrors.name = "Inserisci il nome.";
    }
    if (!form.email.trim()) {
      nextErrors.email = "Inserisci l'email.";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      nextErrors.email = "Email non valida.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }
    mutation.mutate();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? "Modifica membro" : "Nuovo membro"}
      description={
        editing
          ? "Aggiorna i dati anagrafici della persona."
          : "La persona riceverà un invito via email per impostare la password."
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            Annulla
          </Button>
          <Button type="submit" form="member-form" loading={mutation.isPending}>
            {editing ? "Salva modifiche" : "Crea membro"}
          </Button>
        </>
      }
    >
      <form id="member-form" className="space-y-4" onSubmit={submit}>
        <Field label="Nome e cognome" htmlFor="member-name" error={errors.name}>
          <Input
            id="member-name"
            value={form.name}
            onChange={(event) => update("name", event.target.value)}
            placeholder="Mario Rossi"
            autoComplete="name"
          />
        </Field>
        <Field label="Email" htmlFor="member-email" error={errors.email}>
          <Input
            id="member-email"
            type="email"
            value={form.email}
            onChange={(event) => update("email", event.target.value)}
            placeholder="mario@example.com"
            autoComplete="email"
          />
        </Field>
        <Field
          label="Nome Spotify (opzionale)"
          htmlFor="member-spotify"
          hint="Compare in Dashboard accanto al nome reale."
        >
          <Input
            id="member-spotify"
            value={form.spotifyName}
            onChange={(event) => update("spotifyName", event.target.value)}
            placeholder="mario.r"
          />
        </Field>
        <Field
          label="Data di ingresso (opzionale)"
          htmlFor="member-joined"
          hint="Determina l'ordine di assegnazione dei centesimi residui."
        >
          <Input
            id="member-joined"
            type="date"
            value={form.joinedAt}
            onChange={(event) => update("joinedAt", event.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}
