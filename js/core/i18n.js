// Translation helpers (SPEC §10). Locale files look like:
//   { "locale": "en", "messages": { "key": "text with {param}" }, "elements": { "1": ["Hydrogen"] } }

export function createI18n(locale, fallback = null) {
  const numberFormat = new Intl.NumberFormat(locale.locale, { maximumFractionDigits: 2 });

  const exactFormat = new Intl.NumberFormat(locale.locale, { maximumFractionDigits: 6, useGrouping: false });

  function lookup(key) {
    return locale.messages[key] ?? fallback?.messages[key];
  }

  function elementNames(number) {
    return locale.elements[number] ?? fallback?.elements[number] ?? [];
  }

  return {
    locale: locale.locale,
    elementNames,
    /** Compound/ion names for Compounds mode (SPEC §B4.8). */
    chem: locale.chem ?? fallback?.chem ?? null,

    has(key) {
      return lookup(key) !== undefined;
    },

    t(key, params = {}) {
      const template = lookup(key);
      if (template === undefined) return key;
      return template.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m));
    },

    /** Display name: the first accepted name. */
    elementName(number) {
      return elementNames(number)[0] ?? `#${number}`;
    },

    formatNumber(n) {
      return numberFormat.format(n);
    },

    /** Every decimal, no thousands separators: for calculations (SPEC §N4). */
    formatExact(n) {
      return exactFormat.format(n);
    },
  };
}
