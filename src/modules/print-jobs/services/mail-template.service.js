const fs = require('fs/promises');
const path = require('path');
const Handlebars = require('handlebars');

function createMailTemplateService({ templatesDir }) {
    const cache = new Map();

    async function render(templateName, data) {
        const normalizedName = String(templateName || '').trim();
        if (!normalizedName) throw new Error('Template name is required');

        const templatePath = path.join(templatesDir, `${normalizedName}.hbs`);
        let template = cache.get(templatePath);
        if (!template) {
            const source = await fs.readFile(templatePath, 'utf8');
            template = Handlebars.compile(source);
            cache.set(templatePath, template);
        }

        return template(data);
    }

    return { render };
}

module.exports = createMailTemplateService;
