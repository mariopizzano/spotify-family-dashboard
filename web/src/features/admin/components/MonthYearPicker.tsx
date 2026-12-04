import { Select } from "../../../components/ui";
import { MONTH_NAMES } from "../lib";

export function MonthYearPicker({
  month,
  year,
  onChange,
  disabled = false,
}: {
  month: number;
  year: number;
  onChange: (value: { month: number; year: number }) => void;
  disabled?: boolean;
}) {
  const currentYear = new Date().getFullYear();
  const years = new Set<number>();
  for (let offset = -3; offset <= 1; offset += 1) {
    years.add(currentYear + offset);
  }
  years.add(year);
  const sortedYears = [...years].sort((a, b) => a - b);

  return (
    <div className="grid grid-cols-2 gap-3">
      <Select
        aria-label="Mese"
        value={month}
        disabled={disabled}
        onChange={(event) => onChange({ month: Number(event.target.value), year })}
      >
        {MONTH_NAMES.map((name, index) => (
          <option key={name} value={index + 1}>
            {name}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Anno"
        value={year}
        disabled={disabled}
        onChange={(event) => onChange({ month, year: Number(event.target.value) })}
      >
        {sortedYears.map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </Select>
    </div>
  );
}
