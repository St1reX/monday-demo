const NAMED_HTML_ENTITIES = {
    amp: '&',
    apos: "'",
    copy: '©',
    gt: '>',
    lt: '<',
    nbsp: ' ',
    quot: '"',
    reg: '®',
    Oacute: 'Ó',
    oacute: 'ó',
    Aacute: 'Á',
    aacute: 'á',
    Cacute: 'Ć',
    cacute: 'ć',
    Eacute: 'É',
    eacute: 'é',
    Nacute: 'Ń',
    nacute: 'ń',
    Sacute: 'Ś',
    sacute: 'ś',
    Zacute: 'Ź',
    zacute: 'ź',
    Zdot: 'Ż',
    zdot: 'ż',
    Lstrok: 'Ł',
    lstrok: 'ł',
    Lstroke: 'Ł',
    lstroke: 'ł',
};

function decodeHtmlEntities(value) {
    if (value === null || value === undefined) return value;

    return String(value).replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]+);/gi, (entity, code) => {
        if (code[0] === '#') {
            const isHex = code[1]?.toLowerCase() === 'x';
            const numericValue = Number.parseInt(code.slice(isHex ? 2 : 1), isHex ? 16 : 10);
            return Number.isFinite(numericValue) ? String.fromCodePoint(numericValue) : entity;
        }

        return Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, code)
            ? NAMED_HTML_ENTITIES[code]
            : entity;
    });
}

function normalizeHtmlText(value) {
    if (value === null || value === undefined) return null;

    const decoded = decodeHtmlEntities(value)
        .replace(/<[^>]*>/g, ' ')
        .replace(/\u00a0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    return decoded.length ? decoded : null;
}

module.exports = {
    decodeHtmlEntities,
    normalizeHtmlText,
};
