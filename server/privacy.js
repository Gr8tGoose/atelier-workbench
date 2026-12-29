// A link field holds copies of another column, so it is as private as its source.
export function guardPrivacy(app, store) {
  const secret = (owner, field, seen) => {
    if (field.private) return true;
    if (field.type !== "link") return false;
    const at = `${owner.id}/${field.id}`;
    if (seen.has(at)) return false;
    seen.add(at);
    const target =
      field.link.app === owner.id ? owner : store.get("apps", field.link.app);
    const key = target?.fields.find((x) => x.id === field.link.field);
    // An unknown source is treated as private.
    return !key || secret(target, key, seen);
  };
  return {
    ...app,
    fields: app.fields.map((f) =>
      !f.private && secret(app, f, new Set())
        ? { ...f, private: true, inheritedPrivate: true }
        : f,
    ),
  };
}
// Undo the derived flag before a client's copy of the fields is stored.
export function ownPrivacy(field) {
  if (!field?.inheritedPrivate) return field;
  const { private: _private, inheritedPrivate, ...own } = field;
  return own;
}
