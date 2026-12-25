// Writes a value as Lua source for engine.lua to load.
function toLua(value) {
    if (value === undefined || value === null) return 'nil';
    // Every byte as a number, so nothing in a caption can end the string and run as code.
    if (typeof value === 'string') return `"${[...Buffer.from(value)].map((byte) => `\\${String(byte).padStart(3, '0')}`).join('')}"`;
    // Lua takes at most 65,536 tables in one function, and a two-hour timeline has more. So each caption gets its own.
    const alone = (item) => (item && typeof item === 'object' && !Array.isArray(item) ? `(function()return ${toLua(item)} end)()` : toLua(item));
    if (Array.isArray(value)) return `{${value.map(alone).join(',')}}`;
    if (typeof value === 'object') return `{${Object.entries(value).map(([key, item]) => `[${toLua(key)}]=${toLua(item)}`).join(',')}}`;
    if (typeof value === 'boolean' || Number.isFinite(value)) return String(value);
    throw new TypeError(`Can't send ${value} to Resolve`);
}

module.exports = { toLua };
