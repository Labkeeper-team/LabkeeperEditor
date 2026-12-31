import { describeAgentLink } from '../../../view/utils/agentLinks.ts';

/** GH-193: в ответе агента видно, о какой картинке речь, а не слово image */

const STORAGE =
    'https://files.labkeeper.io/storage/user-1/project-e2a5b0de-5f0c-4d2a-9a57-0c9b0a5f1a11/';

test.each([
    // так агент отвечает о замене ссылки: у обеих картинок подпись image
    [
        `${STORAGE}file_seg1_ab12cd.png`,
        'image',
        'file_seg1_ab12cd.png',
        '',
        true,
    ],
    // а так картинку вставляет сам редактор
    [`${STORAGE}img/plot%201.png`, "'image.png'", 'img/plot 1.png', '', true],
    [`${STORAGE}img/plot.png?v=2`, 'График', 'img/plot.png', 'График', true],
    [`${STORAGE}img/plot.png`, 'plot.png', 'img/plot.png', '', true],
    // относительный путь открывал страницу самого проекта: это уже не ссылка
    ['fig.png', 'image', 'fig.png', '', false],
    ['./img/fig.png', 'Схема', 'img/fig.png', 'Схема', false],
    [
        'https://example.com/a.png',
        'image',
        null,
        'https://example.com/a.png',
        true,
    ],
    ['https://example.com/a.png', 'Схема', null, 'Схема', true],
    // адрес с запрещённой схемой разметка обнуляет
    ['', 'image', null, 'image', false],
    [undefined, 'Схема', null, 'Схема', false],
    ['#part', 'Раздел', null, 'Раздел', false],
    [`${STORAGE}100%.png`, 'image', '100%.png', '', true],
])('%s, %s', (url, caption, file, shown, isLink) => {
    expect(describeAgentLink(url, caption)).toEqual({
        href: isLink ? url : null,
        caption: shown,
        file,
    });
});
