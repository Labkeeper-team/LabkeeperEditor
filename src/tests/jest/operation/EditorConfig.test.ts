import { mockContext, mockUserInfoForUnauthorized } from '../common.ts';
import { EditorConfig } from '../../../model/domain.ts';

/**
 * GH-354: преамбулы и концовку LaTeX редактор берёт у сервера один раз за
 * сессию. Ответ без нужных строк не берётся, и карточки остаются на запасных
 */

const CONFIG: EditorConfig = {
    latex: {
        preamble: {
            pdflatex: '\\documentclass{article}\n\\begin{document}\n',
            xelatex:
                '\\documentclass{article}\n\\usepackage{fontspec}\n\\begin{document}\n',
        },
        footer: '\\end{document}',
    },
};

const answer = (body: unknown) => ({
    code: 200,
    body,
    isOk: true,
    isUnauth: false,
    isForbidden: false,
});

/** Запрос уходит без ожидания: даём ему ответить */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test('the config is loaded once and kept for the session', async () => {
    const { startupService, rpi, repository } = mockContext();
    mockUserInfoForUnauthorized(rpi);
    rpi.getEditorConfigRequest = jest.fn().mockResolvedValue(answer(CONFIG));

    await startupService.onAppStartup();
    await settle();
    await startupService.onAppStartup();
    await settle();

    expect(rpi.getEditorConfigRequest).toHaveBeenCalledTimes(1);
    expect(repository.settingsViewModelRepository.editorConfig()).toEqual(
        CONFIG
    );
});

test('an answer without the strings is ignored', async () => {
    const { startupService, rpi, repository } = mockContext();
    mockUserInfoForUnauthorized(rpi);
    rpi.getEditorConfigRequest = jest
        .fn()
        .mockResolvedValue(answer({ latex: { preamble: {} } }));

    await startupService.onAppStartup();
    await settle();

    expect(repository.settingsViewModelRepository.editorConfig()).toBeNull();
});

test('a preamble that does not reach \\begin{document} is ignored', async () => {
    const { startupService, rpi, repository } = mockContext();
    mockUserInfoForUnauthorized(rpi);
    rpi.getEditorConfigRequest = jest.fn().mockResolvedValue(
        answer({
            ...CONFIG,
            latex: {
                ...CONFIG.latex,
                preamble: { ...CONFIG.latex.preamble, pdflatex: '' },
            },
        })
    );

    await startupService.onAppStartup();
    await settle();

    expect(repository.settingsViewModelRepository.editorConfig()).toBeNull();
});

test('the footer card fix uses the server footer', async () => {
    const { programEditorService, programService, repository } = mockContext();
    repository.settingsViewModelRepository.setEditorConfig({
        ...CONFIG,
        latex: { ...CONFIG.latex, footer: '% end\n\\end{document}' },
    });
    programService.setNewProgram({
        segments: [
            {
                type: 'latex',
                text: '\\usepackage{x}',
                parameters: { visible: true },
            },
        ],
        parameters: { roundStrategy: 'noRound' },
    });
    repository.projectViewModelRepository.setProjectType('latex');

    await programEditorService.applyLatexHintFix(
        { fix: 'add_package', package: 'float' },
        CONFIG.latex.preamble.pdflatex
    );

    const texts = programService
        .getCurrentProgram()
        .segments.map((segment) => segment.text);
    expect(texts[texts.length - 1]).toBe('% end\n\\end{document}');
});
