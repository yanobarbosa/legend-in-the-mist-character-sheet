const has = (object, key) => Object.hasOwn(object, key);
const entries = value => value !== null && typeof value === 'object';

function display(value, present) {
  if (!present) return '—';
  if (typeof value === 'string') {
    if (/^data:image\/(?:png|jpeg|gif|webp|avif);base64,/i.test(value)) return { image: value };
    if (value.startsWith('data:')) return 'Arquivo incorporado · ' + value.length.toLocaleString('pt-BR') + ' caracteres';
    return value || '""';
  }
  return JSON.stringify(value);
}

export function differences(cloud, local) {
  const rows = [];
  function compare(path, left, right, hasLeft = true, hasRight = true) {
    if (hasLeft && hasRight && left === right) return;
    if ((!hasLeft && entries(right)) || (!hasRight && entries(left)) ||
        (entries(left) && entries(right) && Array.isArray(left) === Array.isArray(right))) {
      const a = left ?? {};
      const b = right ?? {};
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      if (keys.size || (hasLeft && hasRight)) {
        for (const key of keys) compare([...path, key], a[key], b[key], has(a, key), has(b, key));
        return;
      }
    }
    rows.push([path.join(' › '), display(left, hasLeft), display(right, hasRight)]);
  }
  compare(['Nome'], cloud?.name, local.name, Boolean(cloud));
  if (local.kind === 'herois') compare(['Visibilidade'], cloud?.visibility, local.visibility, Boolean(cloud));
  compare(['Ficha'], cloud ? JSON.parse(cloud.sheet) : {}, JSON.parse(local.sheet));
  return rows;
}
