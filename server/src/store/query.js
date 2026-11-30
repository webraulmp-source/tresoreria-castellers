/** Filtres i ordenació compartits (el magatzem JSON els aplica en memòria; Firestore, al servidor) */
export function matches(row, where) {
  return where.every(([field, op, value]) => {
    const v = row[field];
    switch (op) {
      case '==': return v === value;
      case '!=': return v !== value;
      case '>': return v > value;
      case '>=': return v >= value;
      case '<': return v < value;
      case '<=': return v <= value;
      case 'in': return value.includes(v);
      case 'array-contains': return Array.isArray(v) && v.includes(value);
      default: throw new Error(`Operador no suportat: ${op}`);
    }
  });
}
export function sortBy(rows, orderBy) {
  const [field, dir = 'asc'] = Array.isArray(orderBy) ? orderBy : [orderBy];
  const m = dir === 'desc' ? -1 : 1;
  return [...rows].sort((a, b) => (a[field] > b[field] ? m : a[field] < b[field] ? -m : 0));
}
