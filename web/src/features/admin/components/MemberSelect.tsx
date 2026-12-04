import { Select } from "../../../components/ui";
import type { Member } from "../../../types";

export function MemberSelect({
  members,
  value,
  onChange,
  includeAll = false,
  allLabel = "Tutti i membri",
  placeholder = "Seleziona un membro…",
  id,
  className,
  disabled = false,
}: {
  members: Member[];
  value: string;
  onChange: (value: string) => void;
  includeAll?: boolean;
  allLabel?: string;
  placeholder?: string;
  id?: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <Select
      id={id}
      className={className}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      disabled={disabled}
    >
      <option value="">{includeAll ? allLabel : placeholder}</option>
      {members.map((member) => (
        <option key={member.id} value={member.id}>
          {member.name} — {member.email}
        </option>
      ))}
    </Select>
  );
}
