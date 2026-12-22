/**
 * Family relations that can be connected to share hospital reports and bills.
 *
 * `relation` always means "the other person is my ___" (for example, "mother"
 * means the other account is my mother). Accepted links build the family tree.
 * Seeing a member's bills and reports also needs an accepted info request.
 */
export const FAMILY_RELATIONS = [
  { value: "mother", label: "Mother" },
  { value: "father", label: "Father" },
  { value: "son", label: "Son" },
  { value: "daughter", label: "Daughter" },
  { value: "brother", label: "Brother" },
  { value: "sister", label: "Sister" },
  { value: "husband", label: "Husband" },
  { value: "wife", label: "Wife" },
  { value: "grandfather", label: "Grandfather" },
  { value: "grandmother", label: "Grandmother" },
  { value: "grandson", label: "Grandson" },
  { value: "granddaughter", label: "Granddaughter" },
  { value: "guardian", label: "Guardian" },
  { value: "other", label: "Other family member" },
] as const;

export type FamilyRelation = (typeof FAMILY_RELATIONS)[number]["value"];

/** Labels for relations derived from a link or from the family tree. */
const DERIVED_RELATION_LABELS: Record<string, string> = {
  child: "Child",
  parent: "Parent",
  grandchild: "Grandchild",
  grandparent: "Grandparent",
  sibling: "Sibling",
  ward: "Ward",
  relative: "Family member",
};

export function familyRelationLabel(value: string): string {
  return (
    FAMILY_RELATIONS.find((row) => row.value === value)?.label ??
    DERIVED_RELATION_LABELS[value] ??
    value
  );
}

/** Relation labels that only come from an inverse link or the family tree. */
export function relationLabelForValue(value: string): string {
  return familyRelationLabel(value);
}

export const BILL_PAYMENT_METHOD_LABELS: Record<string, string> = {
  lifelink: "LifeLink Pay",
  cash: "Paid through cash",
};
