import { CalendarDays, Lightbulb, ListChecks, User } from "lucide-react";
import type { Category } from "../lib/types";

const ICONS = { idea: Lightbulb, task: ListChecks, meeting: CalendarDays, personal: User };

export default function CategoryIcon({ category, size = 20 }: { category: Category; size?: number }) {
  const Icon = ICONS[category] || User;
  return <Icon size={size} />;
}
