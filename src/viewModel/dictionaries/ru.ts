import { Translations } from './index.ts';
import { CompileError } from '../../model/domain.ts';

export const ru: Translations = {
    or: 'или',
    login: 'Войти',
    exit: 'Выход',
    delete: 'Удалить',
    run: 'Выполнить',
    loading: 'Выполнение',
    yes: 'Да',
    no: 'Нет',
    add_segment: 'Добавьте код для запуска программы',
    no_comp_segment:
        'Добавьте сегмент с вычислением, чтобы запустить программу',

    warning_dontuselongvarioables: 'Не используйте длинные имена переменных',

    label_add_asciimath: 'Простая формула',
    label_add_markdown: 'Маркдаун',
    label_add_markdown_short: 'MD',
    label_save_to_pdf: 'Сохранить в PDF',
    // GH-315: «Сохранить PDF» после сборки с ошибками
    save_pdf_help: {
        pdf_title: 'PDF готов',
        pdf: 'Откройте его и сохраните через меню «Поделиться» или «Скачать».',
        pdf_in_app:
            'Сайт открыт внутри приложения, и файл может не сохраниться. Если PDF не откроется, скопируйте ссылку и вставьте её в Safari или Chrome.',
        print_title: 'Здесь документ не сохранить',
        print_in_app:
            'Сайт открыт внутри приложения, а оно не умеет печатать страницы. Откройте проект в Safari или Chrome.',
        print_blocked:
            'Браузер не дал открыть окно печати. Разрешите сайту всплывающие окна и нажмите «Сохранить PDF» ещё раз.',
        open: 'Открыть PDF',
        copy: 'Скопировать ссылку',
        link_copied: 'Ссылка скопирована',
        copy_failed: 'Не удалось скопировать ссылку',
    },
    save_pdf_warning: {
        outdated_title: 'Документ изменился после последней сборки',
        build_and_save: 'Собрать и сохранить',
        save_as_is: 'Сохранить как есть',
        download_failed: 'Не удалось скачать PDF, проверьте соединение',
        title: 'PDF собран с ошибками ({count}) и может быть неполным',
        first_error: 'Первая ошибка',
        save_anyway: 'Всё равно сохранить',
        show_errors: 'Показать ошибки',
        fix_with_agent: 'Исправить с агентом',
    },
    label_problems: 'Проблемы',
    label_add_code: 'Вычисление',
    label_add_latex: 'Latex',
    label_add_more: 'Добавить',
    label_add_more_short: 'Еще',

    short_segment: {
        md: 'Маркдаун',
        computational: 'Вычисление',
        latex: 'Latex',
        asciimath: 'Простая формула',
        mermaid: 'Mermaid',
        plantuml: 'PlantUML',
        drawio: 'draw.io',
    },

    segment_placeholder: {
        md: 'Текст в Markdown: # Заголовок, **жирный**, формула $x^2$',
        computational: 'Вычисления по одному на строку, например a = 2',
        latex: 'Текст и команды LaTeX, например \\section{Введение}',
        asciimath: 'Формула, например x^2 + y^2 = r^2',
        mermaid: 'Код схемы Mermaid, например:\nflowchart LR\n  A --> B',
        plantuml: 'Код схемы PlantUML, например:\n@startuml\nA -> B\n@enduml',
        drawio: 'XML схемы draw.io: в diagrams.net выберите «Дополнительно» → «Редактировать диаграмму» и вставьте сюда весь текст',
    },

    diagram: {
        loading: 'Рисуем схему',
        failed: 'Схему не удалось нарисовать',
        bad_drawio_xml:
            'Это не XML схемы draw.io: нужен mxfile или mxGraphModel',
    },

    symbol_palette: {
        title: 'Символы LaTeX',
        search: 'Поиск: альфа, интеграл, leq',
        recent: 'Недавние',
        nothing: 'Ничего не нашлось',
        need_cursor:
            'Поставьте курсор в сегмент LaTeX или Markdown, туда и вставится символ',
        close: 'Закрыть',
        groups: {
            templates: 'Шаблоны',
            greek: 'Греческие',
            operators: 'Операторы',
            relations: 'Отношения',
            arrows: 'Стрелки',
            other: 'Другое',
        },
    },
    segment_type_notice: {
        text: 'Похоже на код LaTeX, а сегмент «{type}»: в документе он превратится в бессмысленный текст. Сделать сегмент LaTeX-сегментом?',
        convert: 'Сделать LaTeX',
        markdown_text:
            'Похоже на Markdown, а сегмент LaTeX: решётки и звёздочки в нём не работают, и сборка упадёт. Сделать сегмент Markdown-сегментом?',
        markdown_convert: 'Сделать Markdown',
        dismiss: 'Оставить',
    },
    segment_error: {
        message: 'Сегмент не удалось показать. Текст не потерян',
        retry: 'Показать снова',
    },

    segment_divider: {
        add: 'Добавить',
        computation: 'Вычисления',
        markdown: 'Маркдаун',
        latex: 'Latex',
        asciimath: 'Простая формула',
        mermaid: 'Mermaid',
        plantuml: 'PlantUML',
        drawio: 'draw.io',
    },
    latex_boundary: {
        header: 'LaTeX заголовок',
        footer: 'LaTeX футер',
        insert_hint: 'Нажмите, чтобы вставить редактируемый сегмент',
    },

    entry_point: {
        label: 'Точка входа',
        segments: 'Сегменты (program.json)',
        main_icon: 'Главный файл: из него собирается PDF',
        make_main: 'Сделать главным',
        segments_note:
            'PDF собирается из {file}, текст сегментов в него не попадёт',
        open_file: 'Открыть файл',
        build_segments: 'Собирать сегменты',
        open_segments: 'Открыть сегменты',
        upload_offer: '{file} это целый документ. Собирать PDF из него?',
        built_from: 'PDF собирается из {file}',
        change: 'Изменить',
        not_saved: 'Изменения не сохранены, PDF собрался бы из старого текста',
        try_again: 'Повторить',
        to_pdf_segments: 'Текст сегментов не попадает в PDF',
        to_pdf_nothing: 'Сначала откройте файл или сегменты',
        load_failed: 'Не удалось загрузить главный файл {file}',
        sign_in_to_view: 'Войдите, чтобы посмотреть исходный код',
        sign_in: 'Войти',
        pdf_not_built: 'PDF ещё не собран',
        delete_main:
            '{file} это главный файл, из него собирается PDF. Сначала выберите другую точку входа в настройках проекта',
        rename_main:
            '{file} это главный файл, у него должно остаться расширение .tex. Сначала выберите другую точку входа в настройках проекта',
        name_taken:
            'Имя program.json занято: так в проекте называются сегменты',
        revert_conflict:
            'Не всё удалось отклонить: у проекта не осталось бы главного файла. Выберите точку входа в настройках проекта и повторите',
        export_conflict:
            'В проекте уже есть свой main.tex, а архив LaTeX из сегментов создаёт файл с таким же именем. Сделайте main.tex главным файлом или переименуйте его',
        file_gone: 'Файла {file} больше нет в проекте',
        change_failed: 'Не удалось сменить точку входа, попробуйте ещё раз',
        close: 'Закрыть',
    },
    tex_entry_note: {
        full_document:
            'PDF собирается из сегментов, а этот файл целый документ со своей преамбулой: через {input} его не подключить. Сделайте его главным.',
        full_document_preamble:
            'В файле есть {class}, но нет {begin}: это преамбула без текста, через {input} её не подключить. Допишите текст и сделайте файл главным.',
        full_document_not_tex:
            'PDF собирается из сегментов, а этот файл целый документ со своей преамбулой: через {input} его не подключить. Главным бывает только файл .tex: переименуйте этот файл.',
        full_document_not_tex_preamble:
            'В файле есть {class}, но нет {begin}: это преамбула без текста, через {input} её не подключить. Главным бывает только файл .tex: допишите текст и переименуйте файл.',
        part_document_end:
            'В файле есть {end}: всё, что стоит в сегментах после {input}, не попадёт в PDF. Уберите эту строку.',
        part_packages:
            'В файле есть {package}, а пакеты подключают в преамбуле, до {begin}. Перенесите эту строку туда.',
        not_included:
            'PDF собирается из сегментов, а этот файл в них не подключён. В документ его добавляет строка {input} в сегменте.',
        include: 'Подключить',
        include_hint: 'Добавить {input} в конец документа',
    },

    interface_tour: {
        label: 'Тур по интерфейсу',
        info_history_button:
            'Кнопки истории необходимы для перехода на более старые версии кода',
        info_computed_segment:
            'Добавляйте сегменты с вычислениями, текстом Markdown, формулами и схемами.',
        info_project_settings:
            'Настройте свой проект, выбирая из предлагаемых параметров',
        info_run:
            'Запустите сборку документа или вычисления. Результат появится в панели просмотра.',
        info_result:
            'Здесь отображается готовый документ: PDF или результат с текстом, формулами, графиками и схемами.',
        info_pdf:
            'Если вы хотите сохранить или распечатать результат вычислений, вы можете конвертировать его в pdf.',
        info_error:
            'Список ошибок, которые были обнаружены в вашем коде во время компиляции.',
        info_add_markdown:
            'Можно добавить сегмент с markdown-текстом.\nТакже доступны вставки значений переменных через ${NAME}.',
        info_canvas:
            'Здесь располагаются сегменты, из которых состоит ваша программа.',
        info_mobile_navigation:
            'Переключайте доступные разделы проекта через это меню. Их набор зависит от режима работы.',
        info_agent_prompt: 'Опишите задачу или задайте вопрос агенту',
        info_agent_files:
            'Загружайте файлы проекта, чтобы агент мог использовать их в работе. Для загрузки необходимо войти в аккаунт.',
        info_agent_settings:
            'Настройте параметры работы агента под свои задачи.',
        info_enter_agent_mode:
            'Откройте режим агента, чтобы создавать документ с помощью ИИ: опишите, что нужно получить, и агент подготовит текст и оформление.',
        info_leave_agent_mode:
            'Вернитесь в полный режим с редактором кода, файлами проекта и результатом.',
    },
    label_no_result_part1: 'Добавьте код или маркдаун',
    label_no_result_part2: 'и нажмите "Выполнить"', //Add the code or markdown and click "RUN"
    delete_modal: 'Вы уверены, что хотите удалить',
    new_project: {
        title: 'Новый проект',
        back: 'Мои проекты',
        name: 'Имя проекта',
        project_type: 'Тип проекта',
        type_latex: 'LaTeX',
        type_latex_hybrid: 'Гибридный LaTeX',
        type_latex_hybrid_hint:
            'Документ из сегментов: можно комбинировать Markdown и LaTeX, а также вставлять вычисления в документ',
        type_latex_classic: 'Классический LaTeX',
        type_latex_classic_hint:
            'Обычный проект LaTeX: вы пишете код в main.tex и сами управляете преамбулой. Можно добавлять другие файлы .tex, картинки и стили',
        type_markdown: 'Markdown',
        type_markdown_hint:
            'Сегменты превращаются в Markdown и показываются прямо в браузере. Быстро, но сложный LaTeX выглядит проще',
        type_from_template:
            'Тип задан шаблоном. Чтобы выбрать его самому, возьмите пустой проект',
        type_from_archive:
            'Тип возьмём из архива. Чтобы выбрать его самому, возьмите пустой проект',
        template: 'С чего начать',
        empty_project: 'Пустой проект',
        empty_project_hint: 'Чистый лист выбранного типа',
        archive: 'Проект из архива',
        archive_hint: 'Zip из экспорта Labkeeper или архив с документом LaTeX',
        archive_choose: 'Загрузить архив',
        archive_replace: 'Другой архив',
        archive_remove: 'Убрать',
        all_templates: 'Все шаблоны',
        categories: {
            labs: 'Лабораторные работы',
            diploma: 'Дипломные работы',
            cv: 'Резюме / CV',
        },
        templates_loading: 'Загружаем шаблоны…',
        templates_error: 'Не удалось загрузить шаблоны',
        templates_retry: 'Повторить',
        template_page: 'О шаблоне',
        agent_mode: 'Открыть в агентском режиме',
        agent_mode_hint: 'Опишите документ, и агент соберёт его сам',
        create: 'Создать проект',
        creating: 'Создаём…',
        error: {
            empty_name: 'Введите имя проекта',
            too_many_projects: 'Слишком много проектов',
            quota_exceeded: 'Превышена квота, подробности в окне',
            template_unavailable: 'Шаблон сейчас недоступен, выберите другой',
            archive_invalid:
                'Это не архив проекта: нужен zip из экспорта Labkeeper или архив с документом LaTeX',
            archive_too_many_files: 'В архиве слишком много файлов',
            archive_too_big: 'Архив или файл в нём слишком большой',
            archive_network:
                'Нет связи с сервером, архив не загрузился. Проверьте интернет и повторите',
            failed: 'Не удалось создать проект, попробуйте ещё раз',
        },
    },
    rounding_mode: {
        label: 'Режим округления',
        without_round: 'Без округления',
        first_digit: 'Первая значащая цифра погрешности',
        five_digits: '5 знаков',
        one_digit: '1 знак',
        two_digits: '2 знака',
        three_digits: '3 знака',
        two_meaning_digits: 'Две значащие цифры погрешности',
        three_meaning_digits: 'Три значащие цифры погрешности',
    },
    pdf_warnings: {
        title: 'Предупреждения',
        place_file: '{file}, строка {line}',
        text_outside_page:
            'Часть текста выходит за край страницы{places}, и в PDF она обрезана. Проверьте широкие таблицы, формулы и длинные строки без пробелов.',
        unresolved_reference:
            'Не найдена ссылка {keys}. В PDF вместо неё стоит `[?]` или `??`.',
        unresolved_references:
            'Не найдены ссылки {keys}{places}. В PDF вместо них стоит `[?]` или `??`.',
        unresolved_reference_unknown:
            'Не найдена ссылка{places}. В PDF вместо неё стоит `[?]` или `??`.',
        missing_character:
            'Часть символов не попала в PDF{places}: в шрифте документа их нет.',
    },
    // GH-316: подсказки к частым ошибкам LaTeX в панели ошибок. GH-439: код,
    // символы и названия пакетов стоят в `апострофах`, на экране это моноширинный шрифт
    latex_hints: {
        place: 'сегмент {segment}, строка {line}',
        // GH-435: символы на разных строках, а место одно, первое
        place_first: 'впервые: сегмент {segment}, строка {line}',
        more_chars: ' и ещё {count}',
        bracket_after_line_break:
            'Сразу после `\\\\` стоит `[`, и LaTeX читает скобку как величину отступа ({place}): строка пропадает. Напишите `\\\\{}[`.',
        tikz_package_missing:
            'Для рисунка TikZ нужен `\\usepackage{tikz}` в преамбуле ({place}). Без него в PDF печатается код.',
        text_after_end_document:
            'Текст после `\\end{document}` ({place}) не попадёт в PDF. Если в проекте два документа, оставьте одну преамбулу и один `\\end{document}`.',
        foreach_in_axis:
            'Внутри `axis` нельзя использовать `\\foreach` с `\\pgfmathsetmacro` ({place}). Подойдёт `\\pgfplotsinvokeforeach` или готовые числа.',
        asbuk_counter:
            '`enumitem` не знает счётчик `\\asbuk*` ({place}). Объявите его в преамбуле: `\\AddEnumerateCounter{\\asbuk}{\\@asbuk}{б}`.',
        unclosed_environment:
            'Окружение `{environment}` не закрыто ({place}). Допишите `\\end{{environment}}`.',
        cyrillic_index:
            'Русские буквы в индексе формулы ({place}) ломают сборку pdfLaTeX или пропадают из PDF. Оберните их в `\\text{}`: `x_{\\text{в}}`.',
        non_breaking_spaces:
            'В код попали неразрывные пробелы из скопированного текста: {count} ({place}). Из-за них ломаются команды.',
        text_before_begin_document:
            'До `\\begin{document}` стоит текст или картинка ({place}). Перенесите их ниже: выше бывают только `\\documentclass`, `\\usepackage` и настройки.',
        package_without_preamble:
            '`\\usepackage` работает только в преамбуле. Нажмите карточку «LaTeX заголовок» над сегментами и допишите пакет перед `\\begin{document}`.',
        preamble_in_body:
            'Команды преамбулы стоят после `\\begin{document}` ({place}). Похоже, в сегмент вставлен целый документ: оставьте одну преамбулу в начале проекта.',
        fix_escape_bracket: 'Поставить \\\\{} перед [',
        fix_add_tikz: 'Добавить \\usepackage{tikz}',
        fix_add_asbuk_counter: 'Добавить в преамбулу',
        fix_wrap_cyrillic_index: 'Обернуть индексы в \\text{}',
        fix_replace_nbsp: 'Заменить на обычные пробелы',
        command_already_defined:
            'Команду `{commands}` уже определил пакет ({place}). Замените `\\newcommand` на `\\renewcommand` или назовите свою команду иначе.',
        amssymb_conflict:
            'Символы `amssymb` уже есть в `newtxmath`, и второй раз они не нужны ({place}). Уберите `\\usepackage{amssymb}`.',
        math_in_macro:
            'В команде `{commands}` формула, а стоит она в обычном тексте ({place}). Оберните её тело в `\\ensuremath{…}`: так она работает и в тексте, и в формуле.',
        math_command_in_text:
            'Команда формулы `{command}` стоит в обычном тексте ({place}). Поставьте её внутрь `$…$`.',
        fix_renewcommand: 'Заменить на \\renewcommand',
        fix_remove_amssymb: 'Убрать amssymb',
        fix_ensuremath: 'Обернуть в \\ensuremath',
        cyrillic_without_t2a:
            'В преамбуле не подключена кириллица ({place}), поэтому русские буквы дают ошибки. Нужны `\\usepackage[T2A]{fontenc}`, `\\usepackage[utf8]{inputenc}` и `\\usepackage[english,russian]{babel}`.',
        inputenc_not_utf8:
            'В преамбуле указана кодировка `{command}` ({place}), а документ хранится в `utf8`, и буквы читаются неверно.',
        fix_use_utf8: 'Заменить на utf8',
        unicode_character:
            'pdfLaTeX не печатает {chars} ({place}). Замените командами LaTeX или переключитесь на XeLaTeX.',
        unicode_character_partly:
            'pdfLaTeX не печатает часть символов ({place}). Замените командами LaTeX, а {unknown} исправьте вручную или переключитесь на XeLaTeX.',
        unicode_character_no_button:
            'pdfLaTeX не печатает {chars} ({place}). Исправьте вручную или переключитесь на XeLaTeX.',
        unicode_character_pdflatex:
            'pdfLaTeX не печатает {chars} ({place}). Замените командами LaTeX.',
        unicode_character_partly_pdflatex:
            'pdfLaTeX не печатает часть символов ({place}). Замените командами LaTeX, а {unknown} исправьте вручную.',
        unicode_character_no_button_pdflatex:
            'pdfLaTeX не печатает {chars} ({place}). Замените вручную командой LaTeX или похожим знаком.',
        unicode_emoji_removed: 'Смайлики при замене исчезнут.',
        double_superscript:
            "Штрих после степени LaTeX считает второй степенью ({place}). Поставьте между ними `{}`: `10^{-5}{}''`.",
        listing_unicode:
            '`listings` под pdfLaTeX не печатает в листинге {chars} ({place}). Особые дефисы и кавычки можно заменить обычными, а кириллицу описать для `listings`.',
        file_not_found:
            'Файла `{file}` нет в проекте ({place}). Загрузите его под этим же именем или проверьте имя в коде.',
        unknown_environment:
            'Окружения `{environment}` нет ({place}). Проверьте название или подключите пакет, где оно описано.',
        font_without_cyrillic:
            'В шрифте документа нет русских букв, и XeLaTeX их пропускает. Задайте шрифт с кириллицей: `\\setmainfont{CMU Serif}`, а для кода `\\setmonofont{CMU Typewriter Text}`.',
        fix_add_cyrillic_encoding: 'Добавить в преамбулу',
        fix_replace_unicode: 'Заменить символы',
        fix_double_superscript: 'Поставить {} перед штрихом',
        fix_listings: 'Поправить листинги',
        fix_open_files: 'Открыть файлы',
        fix_rename_environment: 'Заменить на {suggestion}',
        fix_set_cyrillic_fonts: 'Задать шрифты',
        back_to_pdflatex:
            'Преамбула написана для pdfLaTeX, и в XeLaTeX русские буквы пропадают. Верните pdfLaTeX.',
        polyglossia_with_pdflatex:
            '`polyglossia` работает только в XeLaTeX ({place}), а остальная преамбула написана для pdfLaTeX. Замените `polyglossia` на `babel`.',
        fix_use_pdflatex: 'Вернуть pdfLaTeX',
        fix_replace_polyglossia: 'Заменить на babel',
        rule_outside_table:
            '`\\hline`, `\\midrule` и `\\specialrule` работают только внутри таблицы ({place}). Линию на всю ширину рисует `\\noindent\\rule{\\linewidth}{0.4pt}`.',
        centering_in_table:
            '`\\centering` в ячейке таблицы меняет смысл `\\\\`, и строка не заканчивается ({place}). Поставьте после него `\\arraybackslash`.',
        unbalanced_braces:
            'Не хватает парной скобки: лишняя `}` или незакрытая `{` ({place}). Проверьте строки с `%`: скобка могла уйти в комментарий.',
        package_missing:
            'Нужен пакет `{package}` ({place}). Добавьте `\\usepackage{{package}}` в преамбулу.',
        fix_close_environment: 'Дописать \\end{{environment}}',
        fix_replace_file_name: 'Заменить на {suggestion}',
        fix_add_arraybackslash: 'Добавить \\arraybackslash',
        fix_add_package: 'Добавить \\usepackage{{package}}',
        truncated_code:
            'Похоже, код скопирован не полностью ({place}): окружение `{environment}` не закрыто, последняя строка оборвана. Вставьте код целиком.',
        cyrillic_label:
            'В `label=` вместо команды стоит русская буква `{command}` ({place}), и буквы пунктов пропали. Для пунктов а) б) в) нужно `label=\\asbuk*)`.',
        fix_use_asbuk: 'Заменить на \\asbuk*',
        full_document_input:
            'В файле `{file}` есть преамбула ({place}), а через `\\input` подключают только текст. Сделайте файл главным или оставьте в нём то, что стоит между `\\begin{document}` и `\\end{document}`, без `\\usepackage`.',
        included_end_document:
            'В файле `{file}` стоит `\\end{document}` ({place}): всё, что идёт после его подключения, не попадает в PDF. Уберите эту строку из файла.',
        empty_document:
            'Сегменты пустые, и PDF выйдет пустым. Откройте файл `{file}`: над ним есть кнопки, чтобы подключить его к сегментам или сделать главным.',
        fix_open_file: 'Открыть {file}',
        unclosed_math:
            'Формула открыта знаком `$`, но не закрыта ({place}). Допишите второй `$`: без него ломаются и формулы ниже.',
        unescaped_underscore:
            'Знак `_` в обычном тексте LaTeX принимает за индекс ({place}). В тексте пишите `\\_`.',
        script_outside_math:
            'Индексы и степени работают только в формуле ({place}). Вместо `{command}` напишите `{suggestion}`.',
        fix_wrap_scripts: 'Обернуть в $…$',
        ampersand_in_text:
            'Знак `&` разделяет столбцы таблицы ({place}). В обычном тексте пишите `\\&`.',
        fix_escape_ampersand: 'Заменить на \\&',
        blank_line_in_math:
            'Пустая строка внутри формулы обрывает её ({place}). Уберите пустые строки из `equation`, `align` и других формул.',
        table_colors_package:
            'Для `\\rowcolor`, `\\cellcolor` и `\\columncolor` ({place}) нужна опция `table` у пакета `xcolor` или пакет `colortbl`.',
        fix_escape_underscore: 'Заменить на \\_',
        fix_remove_blank_lines_in_math: 'Убрать пустые строки',
        fix_add_xcolor_table: 'Добавить опцию table в xcolor',
        input_parentheses:
            'Имя файла у `\\input` и `\\include` пишется в фигурных скобках ({place}): `\\input{chapter}`.',
        image_input:
            'Файл `{file}` это картинка, а `\\input` подключает только текст ({place}). Картинку вставляет `\\includegraphics{{file}}`.',
        fix_input_to_includegraphics: 'Заменить на \\includegraphics',
        tag_outside_display:
            '`\\tag` работает только в формуле на отдельной строке ({place}), но не в `$…$`. Оберните формулу в `\\[…\\]` или `equation`.',
        babel_luatex_options:
            'Опции `bidi=basic` и `onchar` у `babel` ({place}) есть только в LuaLaTeX. Уберите их: русскому и английскому они не нужны.',
        truncated_document:
            'Похоже, код скопирован не полностью ({place}): последняя строка оборвана. Вставьте код целиком.',
        fix_input_braces: 'Заменить скобки на {}',
        fix_remove_babel_luatex_options: 'Убрать опции LuaLaTeX',
        // GH-384, GH-387, GH-389, GH-396, GH-397
        tikz_library_missing:
            'Рисунку нужна библиотека TikZ `{package}` ({place}). Добавьте её в список `\\usetikzlibrary{…,{package}}`.',
        fix_add_tikz_library: 'Добавить {package} в \\usetikzlibrary',
        macro_parameter_without_arguments:
            'Команда `{command}` использует `#{count}`, но число аргументов не указано ({place}). Напишите `\\newcommand{{command}}[{count}]{…}`.',
        fix_add_macro_arguments: 'Добавить [{count}]',
        tikz_circle_command:
            'В TikZ нет команды `\\circle` ({place}). Окружность рисуют так: `\\draw (0,0) circle (1cm);`',
        tikz_missing_semicolon:
            'В конце `{command}` не хватает точки с запятой ({place}).',
        tikz_empty_coordinate:
            'В скобках `()` нет координаты ({place}). Впишите её, например `(1,0)`, или уберите скобки.',
        tikz_missing_point:
            'После `--` нет точки ({place}). Допишите координату или уберите лишний `--`.',
        command_typo:
            'Команды `{command}` нет ({place}). Возможно, это опечатка в `{suggestion}`.',
        fix_replace_command_typos: 'Заменить на {suggestion}',
        numero_command:
            'Команды `\\No` в документе нет ({place}), и знак номера пропадает из PDF. Напишите сам знак `№`.',
        fix_replace_numero: 'Заменить на №',
        unsupported_font_size:
            'Класс `{package}` не знает размер `{command}` и печатает `10pt` ({place}). Этот размер есть у класса `{suggestion}`.',
        fix_use_ext_class: 'Заменить на {suggestion}',
        combining_mark:
            'Буква со знаком {chars} ({place}) не печатается ни в pdfLaTeX, ни в XeLaTeX. Замените её командой формулы: `p̄` это `$\\bar{p}$`.',
        combining_mark_no_button:
            'Буква со знаком {chars} ({place}) не печатается ни в pdfLaTeX, ни в XeLaTeX. Замените её вручную командой формулы, например `$\\bar{p}$`.',
        missing_glyph:
            'В шрифте документа нет {chars} ({place}), и XeLaTeX их пропускает. Замените командами LaTeX.',
        missing_glyph_partly:
            'В шрифте документа нет части символов ({place}), и XeLaTeX их пропускает. Замените командами LaTeX, а {unknown} исправьте вручную или задайте другой шрифт.',
        missing_glyph_no_button:
            'В шрифте документа нет {chars} ({place}), и XeLaTeX их пропускает. Исправьте вручную или задайте другой шрифт.',
        command_package_missing:
            'Для команды `{command}` нужен пакет `{package}` ({place}). Добавьте `\\usepackage{{package}}` в преамбулу.',
        local_file_path:
            'Путь `{file}` ведёт на ваш компьютер ({place}), а документ собирается на сервере. Загрузите файл в проект и укажите только имя: `{suggestion}`.',
        program_code_in_latex:
            'Похоже, это код программы, а не LaTeX ({place}). Чтобы показать его в документе, оберните в `\\begin{verbatim}…\\end{verbatim}`. Считать можно в сегменте вычислений.',
        percent_comment:
            'После `%` начинается комментарий ({place}), и конец строки пропал из PDF. Знак процента пишется `\\%`.',
        fix_escape_percent: 'Заменить на \\%',
        straight_quotes_russian:
            'Прямые кавычки `"` в русском документе служебные ({place}): они съедают пробелы и ломают оглавление. Пишите `<<…>>` или «…».',
        fix_replace_straight_quotes: 'Заменить на <<…>>',
        macro_missing_arguments:
            'Команда `{command}` ждёт аргументов: {count}, а получила: {passed} ({place}). Допишите недостающие в фигурных скобках.',
        // GH-424, GH-408, GH-416
        blank_line_in_setup:
            'Пустая строка внутри `{command}{…}` обрывает настройки ({place}). Уберите пустые строки между скобками.',
        fix_remove_blank_lines_in_setup: 'Убрать пустые строки',
        unclosed_display_math:
            'Формула открыта `\\[`, но не закрыта ({place}), и всё ниже LaTeX читает как формулу. Допишите `\\]`.',
        fix_close_display_math: 'Добавить \\]',
        missing_documentclass:
            'В документе нет `\\documentclass`. Она должна стоять первой строкой, раз `\\begin{document}` свой.',
        fix_add_documentclass: 'Добавить \\documentclass',
        missing_begin_document:
            'В документе нет `\\begin{document}`. Поставьте его после преамбулы, затем текст и `\\end{document}`.',
        two_documentclass:
            'В коде два `\\documentclass`, второй здесь: {place}. Похоже, документ вставлен дважды, оставьте один.',
        fix_move_text_below_header: 'Перенести текст в сегмент ниже',
        preamble_below_text:
            'Преамбула стоит ниже текста ({place}). Поднимите сегмент {segment} наверх.',
        fix_move_preamble_up: 'Поднять преамбулу наверх',
        unknown_command_in_preamble:
            'Команды `{command}` нет в подключённых пакетах ({place}). Уберите строку или подключите класс или пакет, где она описана.',
        line_break_without_line:
            '`{command}` стоит в начале абзаца, и переносить нечего ({place}). Уберите его, а отступ сделайте через `\\medskip`.',
        fix_remove_line_break: 'Убрать {command}',
        tag_in_inner_environment:
            '`\\tag` не работает внутри `{environment}` ({place}): номер бывает только у всей формулы. Вынесите его за `\\end{{environment}}`. Если нужен номер у каждой строки, используйте `align`.',
        fix_move_tag_out: 'Вынести \\tag за \\end{{environment}}',
        // GH-415, GH-432, GH-433
        nested_display_math:
            'Окружение `{environment}` само начинает формулу. Уберите `{command}` вокруг него ({place}).',
        fix_remove_outer_math: 'Убрать {command}',
        display_math_in_formula:
            'Окружение `{environment}` само начинает формулу, внутри другой формулы оно не работает ({place}). Замените его на `{suggestion}`.',
        text_before_item:
            'Текст стоит до первого `\\item` ({place}). Перенесите его выше `\\begin{{environment}}` или начните с `\\item`.',
        list_without_items:
            'В списке `{environment}` нет ни одного `\\item` ({place}). Начинайте с него каждый пункт.',
        digit_in_command_name:
            'В имени команды бывают только буквы ({place}). Вместо `{command}` назовите её, например, `{suggestion}`.',
        too_many_columns:
            'В строке таблицы ячеек: {passed}, а столбцов в её описании: {count} ({place}). Добавьте столбец в описание или уберите лишний `&`.',
        frame_needs_fragile:
            'На слайде есть параметр вида `#1`, а beamer понимает его только с опцией `fragile` ({place}).',
        fix_add_fragile: 'Добавить [fragile]',
        math_dollar_in_macro:
            'В команде `{commands}` есть `$…$` ({place}), и внутри формулы она эту формулу закрывает. Замените `$…$` на `\\ensuremath{…}`.',
        fix_dollars_to_ensuremath: 'Заменить на \\ensuremath{…}',
        dvips_option:
            'Опция `dvips` нужна только старой сборке через DVI и мешает pdfLaTeX ({place}). Уберите её.',
        dvips_option_file:
            'Стиль `{file}` написан для старой сборки через DVI. Уберите в нём опцию `dvips`.',
        dvips_option_unknown:
            'Один из стилей документа написан для старой сборки через DVI. Уберите в нём опцию `dvips`.',
        fix_remove_dvips: 'Убрать dvips',
        display_math_in_box:
            'Внутри `\\fbox` нельзя начать формулу через `$$` ({place}). Рамку вокруг формулы рисует `\\[ \\boxed{…} \\]`.',
        fix_fbox_to_boxed: 'Заменить на \\boxed{…}',
        // GH-458, GH-462, GH-457, GH-459, GH-406
        truncated_code_no_end:
            'Похоже, код скопирован не полностью ({place}): окружение `{environment}` не закрыто, и `\\end{document}` в конце нет. Вставьте код целиком.',
        truncated_start:
            'Похоже, код скопирован не с начала: `\\end{{environment}}` стоит без своего `\\begin{{environment}}` ({place}). Вставьте код целиком.',
        function_in_script:
            'Степень или индекс из `{command}` нужно взять в фигурные скобки ({place}): `{suggestion}`.',
        fix_brace_scripts: 'Поставить {}',
        extra_brace_in_math:
            'В формуле лишняя скобка `}` ({place}), последняя здесь: `{command}`. Уберите её.',
        code_line_break:
            '`\\n` это перенос строки из кода программы, в LaTeX такой команды нет ({place}). Чтобы напечатать его, пишите `\\textbackslash n`.',
        fix_escape_code_escapes: 'Заменить на \\textbackslash n',
        empty_check_in_table:
            'Проверка пустого аргумента `{command}` ломает таблицу: знак `&` в ней разделяет столбцы ({place}). Замените проверку на `{suggestion}`.',
        fix_replace_empty_check: 'Заменить проверку',
        bibliography_style_missing:
            'Не указан стиль списка литературы ({place}). Перед `\\bibliography` нужна строка `\\bibliographystyle{{suggestion}}`.',
        fix_add_bibliography_style:
            'Добавить \\bibliographystyle{{suggestion}}',
        nested_frame:
            'Слайд начат внутри другого слайда. Внешний открыт здесь: {place}. Закройте его `\\end{frame}` до следующего `\\begin{frame}`.',
        stress_mark:
            'Ударение над русской буквой скопировано отдельным знаком ({place}), и LaTeX его не печатает. Поставьте ударение командой: `{suggestion}`.',
        straight_quotes_in_code:
            'Прямые кавычки `"` в русском документе служебные, и в `\\texttt` они съедают соседние знаки ({place}). Пишите `\\textquotedbl{}`.',
        fix_replace_code_quotes: 'Заменить на \\textquotedbl{}',
        file_in_folder:
            'Файл `{file}` лежит в папке `{folder}` ({place}). Укажите путь вместе с папкой: `{suggestion}`.',
        file_in_root:
            'Файл `{file}` лежит не в этой папке, а рядом с остальными файлами проекта ({place}). Укажите одно имя: `{suggestion}`.',
        markdown_in_latex:
            'Похоже на Markdown ({place}): решётки и звёздочки в LaTeX не работают. В Markdown-сегменте этот текст соберётся.',
        fix_make_markdown: 'Сделать Markdown-сегментом',
    },
    latex_compiler: {
        label: 'Компилятор LaTeX',
        pdflatex: 'pdfLaTeX',
        pdflatex_hint:
            'Классический движок. Кириллица через T2A, шрифты из TeX Live. Подходит большинству работ',
        xelatex: 'XeLaTeX',
        xelatex_hint:
            'Юникод и системные шрифты через fontspec: турецкий, арабский и другие алфавиты, свои TTF/OTF',
        requires_xelatex: 'Документ требует XeLaTeX',
        switch_to_xelatex: 'Переключить на XeLaTeX',
    },
    label_syntax_highlight: 'Подсветка синтаксиса',
    label_autocompilation: 'Автокомпиляция',

    placeholder_search: 'Введите текст для поиска',
    projects: {
        label: 'Проекты',
        title: 'Название',
        last_modified: 'Изменён',
        add: 'Добавить',
        search_placeholder: 'Поиск по имени или тегу',
        created: 'Создан',
        sort_az: 'от А до Я',
        sort_za: 'от Я до А',
        type: 'Тип',
        access: 'Доступ',
        public: 'Публичный',
        private: 'Личный',
        all: 'Все',
        tags: 'Теги',
        no_tags: 'Без тегов',
        shown: '${shown} из ${total}',
        no_matches: 'Нет проектов под эти фильтры',
        reset_filters: 'Сбросить фильтры',
        empty_title: 'Проектов пока нет',
        empty_text: 'Создайте проект с нуля, из шаблона или из архива',
        link_copied: 'Ссылка скопирована',
        duplicated: 'Копия проекта создана',
        actions: {
            menu: 'Действия с проектом',
            open_new_tab: 'Открыть в новой вкладке',
            rename: 'Переименовать',
            edit_tags: 'Теги…',
            duplicate: 'Сделать копию',
            make_public: 'Сделать публичным',
            make_private: 'Сделать личным',
            copy_link: 'Скопировать ссылку',
            download: 'Скачать архив',
            delete: 'Удалить',
        },
        sidebar: {
            all_projects: 'Все проекты',
            public_projects: 'Публичные',
            private_projects: 'Личные',
            new_tag: 'Новый тег',
            edit_tag: 'Изменить тег',
            tag_menu: 'Действия с тегом',
            edit: 'Изменить',
            tag_name: 'Название',
            tag_color: 'Цвет',
            // названия образцов для экранного диктора, по порядку палитры
            tag_color_names: {
                blue: 'Синий',
                green: 'Зелёный',
                yellow: 'Жёлтый',
                red: 'Красный',
                purple: 'Фиолетовый',
                teal: 'Бирюзовый',
                orange: 'Оранжевый',
                gray: 'Серый',
                own: 'Свой цвет метки',
            },
            tag_projects: 'Проекты',
            tag_projects_hint:
                'Теги хранятся в проектах, поэтому выберите хотя бы один',
            tag_exists: 'Тег с таким названием уже есть',
            delete_tag_confirm:
                'Снять тег «${name}» со всех проектов? Сами проекты останутся.',
        },
        tags_modal: {
            title: 'Теги проекта',
            add_placeholder: 'Новый тег',
            add: 'Добавить',
            empty: 'У проекта пока нет тегов',
            suggestions: 'Ваши теги',
            save: 'Сохранить',
            cancel: 'Отмена',
            duplicate: 'Такой тег у проекта уже есть',
            limit: 'У проекта может быть не больше ${max} тегов',
        },
        errors: {
            empty_name:
                'Имя не должно быть пустым или состоять только из пробелов',
            sessionExpiredReload:
                'Сессия истекла. Пожалуйста, перезагрузите страницу',
            tags_failed: 'Не удалось сохранить теги',
            visibility_failed: 'Не удалось изменить доступ',
            duplicate_failed: 'Не удалось скопировать проект',
            duplicate_tags_failed:
                'Копия создана, но перенести теги не удалось',
            download_failed: 'Не удалось скачать архив',
            rename_failed: 'Не удалось переименовать проект',
            rename_busy:
                'Проект занят агентом. Попробуйте переименовать через несколько секунд',
            delete_failed: 'Не удалось удалить проект',
            copy_link_failed: 'Не удалось скопировать ссылку',
            project_busy: 'Проект сейчас занят. Попробуйте через минуту',
        },
    },
    segment: {
        code: 'код',
        markdown: 'маркдаун',
        visible: 'Показывать',
        hide_assignment_with_values: 'Скрыть формулу с подставленными числами',
        hide_array: 'Скрыть массив',
        hide_general_formula:
            'Скрыть общую формулу погрешности с частными производными',
        hide_infl_assignment: 'Скрыть формулу погрешности',
        hide_infl_assignment_with_values:
            'Скрыть формулу погрешности с подставленными числами',
        errors: {
            project_busy:
                'Файл {file} не вставлен: проект занят сборкой или другой операцией. Вставьте его ещё раз через минуту',
            image_moved_out_of_preamble:
                'Картинка не может стоять в преамбуле, до \\begin{document}: сборка упала бы. Она встала сразу после \\begin{document}',
            non_authorized_paste_file:
                'Чтобы загружать файлы в проект, войдите в аккаунт',
            file_uploaded_to_project:
                'Файл {file} загружен в проект: LaTeX найдёт его по имени',
            non_authorized_paste_image:
                'Чтобы вставить изображение, необходимо авторизоваться',
            paste_file_not_supported:
                'В сегмент «${replace1}» файл не вставить. Изображения и файлы можно вставлять в сегменты Markdown, LaTeX и «Вычисление»',
            paste_file_unsupported:
                'Файл «${file}» не вставить в сегмент «${segment}»: сюда вставляются ${allowed}. Остальные файлы добавляйте через менеджер файлов',
            paste_file_kinds: {
                image: 'картинки',
                csv: 'таблицы .csv',
                tex: 'файлы .tex',
                project_file: 'классы и пакеты LaTeX (.cls, .sty, .bib)',
                and: ' и ',
            },
            paste_tex_markdown_project:
                'Файл .tex подключается только в проекте LaTeX. Тип проекта меняется в настройках над сегментами',
        },
        latex: 'latex',
        asciimath: 'простая формула',
        no_computation_result: 'Отсутствует результат вычислений',
        run_to_view: 'Нажмите кнопку "Выполнить"',
        hide_assignment:
            'Скрыть основную формулу, по которой делаются вычисления',
        hide_value: 'Скрыть конечный числовой результат',
        hide_infl: 'Скрыть конечный результат погрешности',
    },

    instructions: {
        label: 'Помощь',
        adding_segment: 'Добавить сегмент',
    },

    viewer: {
        no_pdf: 'Нажмите кнопку «Выполнить», чтобы отобразить PDF-файл',
        compiling: 'Собираем документ…',
        pdf_loading: 'Загрузка PDF…',
        agent_marks_loading: 'Отмечаем правки агента…',
        agent_mark_hint:
            'Это не часть PDF: так отмечена правка агента. Нажмите, чтобы открыть её в редакторе',
        mode: {
            label: 'Тип проекта',
            markdown: 'markdown',
            latex: 'latex',
        },
    },
    synctex: {
        to_pdf: 'К PDF',
        to_editor: 'К коду',
        errors: {
            no_pdf: 'Сначала выполните проект, чтобы появился PDF.',
            no_cursor: 'Сначала установите курсор в сегменте или файле.',
            no_pdf_selection: 'Кликните в PDF, чтобы выбрать позицию.',
            failed: 'Не удалось синхронизировать позицию. Перекомпилируйте и попробуйте снова.',
            locked: 'PDF сейчас обрабатывается. Попробуйте ещё раз чуть позже.',
            missing: 'Собранного PDF нет. Выполните проект и попробуйте снова.',
            rebuild_to_editor: 'Чтобы перейти к коду, соберите проект ещё раз',
            rebuild_to_pdf: 'Чтобы перейти к PDF, соберите проект ещё раз',
        },
    },
    header_menu: {
        menu: 'Меню',
        templates: 'Шаблоны',
        privacy_policy: 'Политика конфиденциальности',
        tokens: 'Токены',
        top_up_balance: 'Пополнить баланс',
        about: 'О нас',
        contact_us: 'Связаться с нами',
        my_projects: 'Мои проекты',
        logout: 'Выход',
        logout_confirmation: 'Вы уверены, что хотите выйти?',
        share: 'Поделиться',
        language: 'Язык',
        change_language_to: 'Поменять язык на «{language}»',
        github: 'GitHub',
    },
    hotkeys: {
        open: 'Сочетания клавиш',
        title: 'Сочетания клавиш',
        slide_more: 'Остальные в меню справки:',
        sections: {
            project: 'Проект',
            editing: 'Правка',
            chat: 'Чат агента',
        },
        actions: {
            search_open: 'Поиск по сегментам',
            search_step: 'Следующее и предыдущее совпадение',
            file_manager: 'Показать или скрыть файлы',
            sync_to_pdf: 'Из кода в PDF',
            sync_to_editor: 'Из PDF в код',
            segment_step: 'Предыдущий и следующий сегмент',
            add_latex: 'Добавить LaTeX-сегмент',
            compile: 'Собрать проект',
            send_errors_to_agent: 'Отправить ошибки агенту',
            viewer_pdf: 'Итоговый документ',
            viewer_chat: 'Чат агента',
            agent_mode: 'Агентский режим',
            save: 'Собрать проект, в открытом файле сохранить его',
            undo: 'Отменить',
            redo: 'Повторить',
            escape: 'Закрыть поиск, панель или окно, вернуться к основному экрану',
            chat_send: 'Отправить запрос',
            chat_newline: 'Новая строка',
            chat_mode: 'Режим «Агент» или «Вопрос»',
        },
    },
    project_export: {
        label: 'Экспорт',
        labkeeper: 'Архив Labkeeper',
        labkeeper_hint:
            'Копия проекта как есть: сегменты, настройки и ваши файлы',
        tex: 'Архив LaTeX',
        tex_hint:
            'main.tex из всех сегментов, ваши файлы и картинки результата. Собирается в любом редакторе LaTeX, например в Overleaf. Перед выгрузкой проект собирается так же, как при нажатии кнопки «Выполнить» со списанием токенов',
        tex_main_hint:
            'Ваши файлы под своими именами и картинки, которые построили сегменты. Главный файл {file}, сгенерированного main.tex в архиве нет. Собирается в любом редакторе LaTeX, например в Overleaf. Перед выгрузкой проект собирается так же, как при нажатии кнопки «Выполнить» со списанием токенов',
        preparing: 'Готовим архив…',
        program_errors:
            'В программе есть ошибки, архив LaTeX не собран. Они показаны в списке проблем',
        tex_latex_only:
            'Архив LaTeX собирается только из проекта LaTeX. Тип проекта меняется в этом же меню',
        manifest_name_taken:
            'Имя project.json занято: в архиве проекта под ним лежит описание проекта. Назовите файл иначе',
        manifest_name_note:
            'Имя {file} занято: в архиве проекта под ним лежит описание проекта. Пока файл так называется, архив Labkeeper не скачать.',
        manifest_rename: 'Переименовать',
        manifest_conflict:
            'В проекте есть файл project.json, а в архиве под этим именем лежит описание проекта. Переименуйте файл и скачайте архив ещё раз',
    },
    agent_mode: {
        leave: 'Открыть полный редактор кода',
        enter: 'Агентский режим',
        enter_hint: 'Только агент и собранный PDF, без редактора',
        no_pdf: 'Опишите агенту PDF-файл, который вы хотели бы видеть',
        document: 'Итоговый документ',
    },
    agent_chat: {
        // GH-271: голосовой ввод в поле агента
        voice: {
            start: 'Голосовой ввод',
            stop: 'Остановить запись и распознать',
            recognizing: 'Распознаём речь…',
            price_hint:
                'до ${seconds} с, ${cost} токена за каждые начатые 15 с',
            errors: {
                denied: 'Нет доступа к микрофону. Разрешите его в настройках браузера',
                no_microphone: 'Микрофон не найден',
                unsupported: 'Этот браузер не умеет записывать звук',
                failed: 'Не удалось записать или распознать голос. Попробуйте ещё раз',
                too_short: 'Запись слишком короткая',
                nothing_heard: 'В записи не удалось разобрать слов',
                not_recognized:
                    'Не удалось распознать запись. Попробуйте ещё раз',
                no_tokens: 'Не хватает токенов на распознавание речи',
                too_long: 'Запись слишком длинная для распознавания',
                unavailable: 'Распознавание речи сейчас недоступно',
            },
        },
        tab_label: 'Агент',
        pdf_tab_label: 'Итоговый документ',
        placeholder: 'Опишите, что сделать с документом',
        placeholder_ask: 'Спросите о документе, агент его не изменит',
        mode_agent: 'Агент',
        mode_ask: 'Вопрос',
        mode_agent_hint:
            'Режим «Агент»: агент правит документ. Нажмите или Shift+Tab, чтобы только задать вопрос',
        mode_ask_hint:
            'Режим «Вопрос»: агент только читает документ и отвечает, ничего не меняя. Нажмите или Shift+Tab, чтобы вернуть правки',
        ask_banner: 'Режим «Вопрос»: агент только отвечает и не меняет проект',
        ask_banner_switch: 'Включить «Агент»',
        mode_setting: 'Режим',
        mode_setting_hint:
            'В режиме «Агент» агент правит документ. В режиме «Вопрос» он только читает и отвечает: так можно спросить, ничего не меняя',
        resize_prompt: 'Высота поля запроса',
        send: 'Отправить',
        abort: 'Прервать',
        disclaimer: 'ИИ может ошибаться. Проверяйте сгенерированный код',
        result: 'Ответ',
        error: 'Ошибка',
        notice: 'Примечание',
        buy_tokens: 'Перейти к покупке токенов',
        // общая подсказка: под отказом, который вход не снимает, обещать нечего
        guest_login_hint:
            'Вы не вошли в аккаунт. Под аккаунтом у агента свой баланс токенов и своя история',
        guest_login_hint_limit:
            'Вы не вошли в аккаунт, поэтому у агента действует лимит для незарегистрированных. Вход его снимает: запросы идут из вашего баланса токенов, история и правки остаются в документе. Число итераций, размер контекста и десять минут на прогон ограничены и после входа',
        guest_login_action: 'Войти',
        clear_history: 'Очистить историю',
        clear_history_confirm: 'Вы уверены, что хотите очистить историю?',
        clear_history_dont_ask: 'Больше не спрашивать',
        history_loading: 'Загружаем историю',
        history_error: 'Не удалось загрузить историю',
        history_clear_error: 'Не удалось очистить историю. Попробуйте ещё раз',
        run_blocked: 'Агент работает',
        context_size: 'Размер контекста',
        max_iterations: 'Максимум итераций',
        context_size_hint:
            'Сколько токенов агент может потратить на один вызов модели. Чем больше контекст, тем точнее ответ и дороже запрос',
        max_iterations_hint:
            'Сколько шагов агент сделает, прежде чем остановиться. Чем больше шагов, тем сложнее задачи и дороже запрос',
        guest_limits_hint:
            'Без входа агенту доступно {iterations} итераций и контекст {tokens} на прогон. После входа лимиты выше: до {maxIterations} итераций и контекст до {maxTokens}, а регистрация бесплатна',
        compilation: 'Компиляция',
        compilation_allowed: 'Разрешить агенту компилировать',
        compilation_allowed_hint:
            'Агент сможет собрать документ, чтобы проверить свои правки. После прогона со сборкой откроется результат',
        pdf_marks: 'Правки в PDF',
        pdf_marks_shown: 'Отмечать правки агента в PDF',
        pdf_marks_hint_markdown:
            'Зелёная рамка поверх PDF показывает, где агент изменил текст. В Markdown-проекте правки не отмечаются: отметки ставятся только в PDF LaTeX-проекта',
        pdf_marks_hint:
            'Зелёная рамка поверх PDF показывает, где агент изменил текст. Нажатие на неё открывает правку в редакторе',
        settings: 'Настройки агента',
        settings_close: 'Закрыть настройки',
        editing_locked: 'Пока агент работает, документ менять нельзя',
        project_busy:
            'Агент ещё работает над проектом или останавливается. Документ откроется для правок, когда он закончит',
        project_busy_save:
            'Проект занят агентом. Правки откроются, когда он закончит',
        leave_confirm: 'Агент ещё работает. Точно уйти со страницы?',
        send_errors: 'Отправить агенту',
        errors_prompt: 'Исправь ошибки компиляции:',
        errors_prompt_busy:
            'В поле агента уже есть текст. Отправьте или сотрите его и нажмите кнопку ещё раз',
        errors_agent_running:
            'Агент ещё работает. Дождитесь окончания и отправьте ошибки снова',
        event: {
            model_call: 'Обращение к модели',
            compile_started: 'Сборка документа',
            compile_finished: 'Документ собран',
            compile_failed: 'Сборка с ошибками',
            add_segment: 'Добавлен сегмент №{segment}',
            add_lines_to_segment: 'Изменён сегмент №{segment}',
            delete_lines_from_segment: 'Удалены строки из сегмента №{segment}',
            add_file: 'Добавлен файл',
            add_lines_to_file: 'Изменён файл',
            delete_lines_from_file: 'Удалены строки из файла',
            replace_text_in_segment: 'Заменены строки в сегменте №{segment}',
            replace_text_in_file: 'Заменены строки в файле',
            add_segment_plain: 'Добавлен сегмент',
            add_lines_to_segment_plain: 'Изменён сегмент',
            delete_lines_from_segment_plain: 'Удалены строки из сегмента',
            add_file_plain: 'Добавлен файл',
            add_lines_to_file_plain: 'Изменён файл',
            delete_lines_from_file_plain: 'Удалены строки из файла',
            replace_text_in_segment_plain: 'Заменены строки в сегменте',
            replace_text_in_file_plain: 'Заменены строки в файле',
            delete_segment: 'Удалён сегмент №{segment}',
            delete_file: 'Удалён файл',
            delete_segment_plain: 'Удалён сегмент',
            delete_file_plain: 'Удалён файл',
            set_segment_parameters: 'Изменены параметры сегмента №{segment}',
            set_segment_parameters_plain: 'Изменены параметры сегмента',
            set_project_parameters: 'Изменены параметры проекта',
            set_project_parameters_plain: 'Изменены параметры проекта',
            list_workspace: 'Просмотр структуры документа',
            read_segment: 'Чтение сегмента',
            read_segments: 'Чтение сегментов',
            search_segments: 'Поиск по сегментам',
            read_file: 'Чтение файла',
            read_text_from_image: 'Распознавание текста на картинке',
            read_wiki: 'Чтение документации',
            done: 'Завершение работы',
            unknown_tool: 'Агент выполнил действие',
        },
        change: {
            segment: 'Сегмент №{segment}',
            file: 'Файл {file}',
            project: 'Параметры проекта',
            other: 'Место без имени',
            more: 'и другие места документа',
        },
        stop: {
            ContextOverflow:
                'Задача не поместилась в контекст. Уменьшите объём запроса или увеличьте размер контекста',
            IterationLimit:
                'Агент не уложился в отведённые шаги. Изменения, которые он успел сделать, уже в документе. Попробуйте увеличить максимум итераций или разбить задачу',
            Timeout:
                'Агента остановил сервер по времени, но итог он написать успел. Изменения уже в документе',
            // призыв войти приезжает отдельным блоком, в тексте ошибки он был бы вторым
            UnauthorizedLimitExceeded: 'Лимит без регистрации исчерпан',
            PaymentRequired:
                'Закончились токены. Пополните баланс, чтобы продолжить',
            Locked: 'Агент уже запущен в другой вкладке или документ сейчас меняется. Дождитесь окончания и повторите',
            PromptTooLong:
                'Запрос слишком длинный. Сократите текст и отправьте ещё раз',
            QuotaExceeded:
                'Агент остановлен: следующая правка вышла бы за квоту. То, что он успел сделать до этого, уже в документе',
            UnknownError: 'Что-то пошло не так. Попробуйте ещё раз',
            ProviderUnavailable:
                'ИИ-провайдер сейчас недоступен. Дело не в вашем документе и не в балансе: попробуйте ещё раз через несколько минут',
            compilation_limit:
                'Агент исчерпал лимит сборок за один прогон. Изменения, которые он успел сделать, уже в документе. Соберите документ кнопкой «Выполнить» или попросите агента продолжить',
            guest_partial_limit:
                'Агенту не хватило лимита для незарегистрированных: у гостя меньше шагов, контекста и времени на прогон. Изменения, которые он успел сделать, уже в документе. После входа лимиты намного больше, а регистрация бесплатна',
            guest_compilation_limit:
                'Агент исчерпал лимит сборок для незарегистрированных. Изменения, которые он успел сделать, уже в документе. После входа лимиты больше, а регистрация бесплатна',
            timeout: 'Агент не уложился в десять минут. Попробуйте ещё раз',
            disconnected: 'Связь с агентом потеряна. Попробуйте ещё раз',
            connect_failed:
                'Не удалось соединиться с агентом. Проверьте сеть и попробуйте ещё раз',
            save_failed:
                'Не удалось сохранить документ перед запуском. Агент работал бы со старой версией, поэтому запуск отменён',
            save_locked:
                'Агент ещё завершает прошлый запрос, и документ пока нельзя сохранить. Попробуйте через несколько секунд',
            sync_failed:
                'Не удалось сверить документ с сервером после прошлого прогона. Запуск отменён, чтобы не затереть правку агента: обновите страницу и попробуйте ещё раз',
            aborted:
                'Прогон прерван. Агент успел поправить эти места, и его правки остались в документе:',
            aborted_nothing: 'Прогон прерван. Изменить агент ничего не успел',
            aborted_guest:
                'Прогон прерван. Без входа в аккаунт правки агента приходят только в конце прогона, поэтому результат потерян целиком и документ остался прежним',
            aborted_unsynced:
                'Прогон прерван, но не удалось перечитать документ и выяснить, что успел изменить агент. Обновите страницу',
        },
        context_usage: 'Контекст заполнен на {percent}%',
        context_usage_hint: 'Занято {used} из {max} токенов контекста',
        checkpoint: {
            region: 'Правки агента',
            accept: 'Принять',
            revert_count: {
                one: 'Откатить {n} запрос',
                few: 'Откатить {n} запроса',
                many: 'Откатить {n} запросов',
                other: 'Откатить {n} запроса',
            },
            revert_plain: 'Откатить правки',
            confirm_title: 'Откатить изменения?',
            confirm_text:
                'Правки агента в документе отменятся, а подсвеченные запросы удалятся из истории. Вернуть их не получится',
            confirm_text_plain:
                'Правки агента в документе отменятся. Вернуть их не получится',
            confirm_dont_ask: 'Больше не спрашивать',
            cancel: 'Отмена',
            history_failed:
                'Правки отменены, но часть запросов не удалось убрать из истории. Обновите страницу',
            history_unavailable:
                'Не удалось загрузить историю, поэтому откат отменён. Попробуйте ещё раз',
            changes_count: {
                one: 'Всего {n} изменение',
                few: 'Всего {n} изменения',
                many: 'Всего {n} изменений',
                other: 'Всего {n} изменения',
            },
            settings_title: 'Откат правок',
            mode_last: 'Последний запрос',
            mode_range: 'Несколько запросов',
            mode_hint:
                'Последний запрос: перед новым запросом прошлые правки принимаются сами, и откатить можно только последний. Несколько запросов: правки копятся, и откат уносит все запросы с тех пор, как правок не было',
            confirm_setting: 'Спрашивать перед откатом',
        },
        steps_toggle: 'Шаги агента: {count}',
        files: {
            drop_title: 'Перетащите или вставьте файл сюда',
            drop_hint: 'или нажмите, чтобы добавить его в документ',
            guest_hint: 'Работа с файлами доступна после авторизации',
            upload: 'Загрузить файл',
            // GH-244: подпись крестика у файла для экранного диктора
            delete: 'Удалить файл {name}',
            mention: 'Добавь в документ файл {name}, который я загрузил',
        },
    },
    mobile_view: {
        files: 'Файлы',
        editor: 'Редактор',
        pdf: 'PDF',
        chat: 'Агент',
        to_agent: 'Открыть агента',
    },
    tokens_page: {
        title: 'Пополните баланс токенов',
        subtitle:
            'Токены используются для вычислений, генерации с помощью ИИ и других ресурсоемких возможностей Labkeeper.',
        balance_title: 'Ваш баланс:',
        balance_caption: 'Доступно токенов',
        unauth_balance_caption:
            'Войдите в аккаунт, чтобы увидеть баланс и купить токены.',
        buy_title: 'Выберите пакет',
        buy_subtitle:
            'Покупка пока подготовлена как моковый сценарий: оплату подключим отдельно.',
        buy_section_headline_lead: 'Единый баланс',
        buy_section_headline_rest: 'для всех\nваших задач',
        buy_section_intro:
            'В Labkeeper действует прозрачная система токенов. Это универсальная внутренняя валюта, которая позволяет вам гибко распределять ресурсы платформы под текущие нужды проекта — будь то генерация контента с помощью ИИ или сложные серверные вычисления. Вы платите только за то, что реально используете.',
        buy_packages_heading: 'Варианты пополнения:',
        authenticated_buy_balance_prefix: 'Ваш баланс:',
        package_quantity_label: 'токенов',
        package_card_subline_template: '{quantity} за {price}',
        pricing_loading: 'Загружаем актуальные цены...',
        pricing_error:
            'Не удалось загрузить актуальные цены. Попробуйте обновить страницу.',
        pricing_empty: 'Доступных тарифов сейчас нет.',
        buy_button: 'Купить',
        popular: 'Популярно',
        tokens_amount: 'токенов',
        free_benefits: {
            initial_label: 'При регистрации',
            initial_caption: 'сразу на баланс нового аккаунта',
            refill_label: 'Регулярное пополнение',
            refill_caption: 'бесплатно каждые {period}',
        },
        usage_title: 'На что\nрасходуются\nтокены',
        usage_items: [
            {
                key: 'agent',
                heading: 'Работа с AI-ассистентом (GPT)',
                body: 'Попросите нейросеть написать структуру документа, перевести текст в формат Markdown или найти ошибку в коде.',
            },
            {
                key: 'compilation',
                heading: 'Серверная компиляция',
                body: 'Собирайте самые тяжелые PDF-документы без зависаний. Токены списываются строго за время работы мощного удалённого компилятора.',
            },
            {
                key: 'images',
                heading: 'Распознавание изображений и сканов',
                body: 'Агент распознаёт текст на картинках и в отсканированных PDF, например на фото конспекта или снимке таблицы, и переносит его в документ.',
            },
            {
                key: 'voice',
                heading: 'Голосовой ввод',
                body: 'Продиктуйте запрос агенту в микрофон: речь превратится в текст в поле запроса, и его можно поправить перед отправкой.',
            },
        ],
        usage_rates: {
            latex_compilation:
                'LaTeX-компиляция: {tokens} за 1 секунду работы сервера.',
            markdown_compilation:
                'Markdown-компиляция: {tokens} за 1 секунду работы сервера.',
            gpt_text_prompt: 'Текстовый GPT-запрос: {tokens} за 1 запрос.',
            text_recognition:
                'Распознавание: {tokens} за 1 изображение или страницу PDF.',
            speech_recognition:
                'Голосовой ввод: {tokens} за каждые начатые 15 секунд записи.',
            speech_max_duration: 'Одна запись длится до {seconds} секунд.',
        },
        modal: {
            title: 'Покупка токенов',
            gateway_notice:
                'Оплата производится через безопасный платёжный шлюз ЮKassa',
            consent_offer_prefix:
                'Нажимая кнопку «Перейти к оплате», Вы принимаете ',
            consent_offer_link: 'Публичную оферту',
            consent_privacy_prefix:
                'Нажимая «Перейти к оплате», Вы даёте согласие ',
            consent_privacy_link: 'на обработку персональных данных',
            consent_privacy_policy_prefix:
                'Нажимая «Перейти к оплате», Вы соглашаетесь с ',
            consent_privacy_policy_link: 'Политикой конфиденциальности',
            pay_button: 'Перейти к оплате',
            payment_loading: 'Создаём платёж...',
            payment_error:
                'Не удалось создать платёж. Попробуйте ещё раз позже.',
            widget_error:
                'Не удалось открыть платёжную форму. Попробуйте ещё раз позже.',
        },
        navigation: {
            templates: 'Шаблоны',
            tokens: 'Токены',
            blog: 'База знаний',
            advantages: 'Преимущества',
            features: 'Возможности',
            about: 'О нас',
            login: 'Войти',
            logout: 'Выйти',
            editor: 'Редактор',
            projects: 'Мои проекты',
        },
        footer: {
            copyright: `© 2024—${new Date().getFullYear()}`,
            wiki_nav: 'Wiki проекта',
            nav_aria: 'Навигация по сайту',
            contact_label: 'Написать нам',
        },
    },

    compile_error: {
        [CompileError.CODE_NO_END_QUOTES]: 'Нет закрывающих кавычек',
        [CompileError.UNKNOWN_SYMBOL]: 'Неизвестный символ',
        [CompileError.QUOTA_EXCEEDED]: 'Превышена квота',
        [CompileError.OPERATOR_EXPECTED]: 'Ожидался оператор',
        [CompileError.NUMBER_EXPECTED]: 'Ожидалось число',
        [CompileError.NAME_EXPECTED]: 'Ожидалось имя переменной',
        [CompileError.NO_SUCH_VARIABLE]: 'Несуществующая переменная',
        [CompileError.STRING_ARGUMENT_EXPECTED]:
            'Ожидался аргумент в виде строки',
        [CompileError.ARRAY_ARGUMENT_EXPECTED]:
            'Ожидался аргумент в виде массива',
        [CompileError.NO_SUCH_FUNCTION]: 'Функция {function} не существует',
        [CompileError.ARITHMETIC_ERROR]: 'Ошибка деления на ноль',
        [CompileError.CANCELED]: 'Вычисления отменены',
        [CompileError.NOT_ENOUGH_WORKERS]:
            'На серверах не хватает вычислительной мощности для компиляции',
        [CompileError.INCORRECT_ARGUMENT_SIZE]:
            'Неправильное количество аргументов в функции',
        [CompileError.VARIABLE_INSERT_ERROR]:
            'Ошибка подстановки переменной в Markdown-текст',
        [CompileError.INCORRECT_ARGUMENTS_COUNT]:
            'Неверное количество аргументов в функции',
        [CompileError.FILE_USAGE_NOT_ALLOWED]:
            'Для использования файлов и работы с графиками необходимо авторизоваться',
        [CompileError.TOO_MUCH_FILES]: 'Слишком много файлов на один проект',
        [CompileError.INCORRECT_ARGUMENT]: 'Некорректный аргумент в функции',
        [CompileError.FUNCTION_HAS_NO_RETURN_VALUE]:
            'Отсутствует возвращаемое значение в функции',
        [CompileError.MULTIPLE_ERROR]: 'Множественные ошибки',
        [CompileError.LOGIN_REQUIRED]:
            'Сборки без входа на сегодня закончились. Войдите, чтобы собрать документ',
        [CompileError.NAME_RESERVED]:
            'E и PI нельзя использовать в названии переменной',
        [CompileError.INCORRECT_INFL_DEFINITION_ARRAY_SIZE]:
            'Погрешность нельзя задавать массивом',
        [CompileError.INCORRECT_INFL_DEFINITION_VALUE_WITH_INFL]:
            'Погрешность не должна задаваться значением, у которого уже есть погрешность',
        [CompileError.ARRAY_HAVE_ONLY_ZERO_VALUES]:
            'Массив не может содержать только нули. Возможно, стоит проверить погрешность и режим округления.',
        [CompileError.LATEX_ERROR]: 'Ошибка компиляции LaTeX',
        [CompileError.MAIN_FILE_NOT_FOUND]:
            'Главный файл {file} не найден. Выберите другую точку входа в настройках проекта',
    },
    error_common: {
        segment: 'Сегмент',
        file: 'Файл',
        common_errors: 'Общие ошибки',
        line: 'строка',
        operator_expected: 'Ожидался оператор',
        now: 'Сейчас',
        max: 'Максимум',
        new_line: 'Новая линия',
        variable: 'Переменная',
        // GH-397: ошибки в служебных файлах сборки, которых нет в проекте
        aux_files: {
            toc: 'Оглавление: проверьте заголовки разделов',
            lof: 'Список рисунков: проверьте подписи',
            lot: 'Список таблиц: проверьте подписи',
            bbl: 'Библиография: проверьте файл .bib',
            aux: 'Служебный файл сборки: проверьте заголовки и \\label',
        },
    },
    authorization: {
        login_reasons: {
            files: 'Документ с файлами соберётся после входа. Вход бесплатный',
            compile_limit:
                'Сборки без входа на сегодня закончились. Документ соберётся после входа',
            clone: 'Копия сохранится в вашем аккаунте. Вход бесплатный',
            file_manager: 'Файлы хранятся в аккаунте. Вход бесплатный',
        },
        title: 'Авторизация',
        loginVia: 'Войти через',
        loginAndPasswoord: 'Логин и пароль',
        login: 'Войти',
        loginInput: 'Логин',
        password: 'Пароль',
        registration: 'Регистрация',
        forgotPassword: 'Забыли пароль?',
        sendCode: 'Отправить код',
        confirmCode: 'Подтвердить код',
        resendCode: 'Отправить код повторно',
        save: 'Сохранить',
        confirmPassword: 'Подтвердите пароль',
        alreadyHaveAccount: 'Уже есть аккаунт?',
        createAccount: 'Создать аккаунт',
        continue: 'Продолжить',
        closeConfirmation: {
            title: 'Прервать процесс?',
            description:
                'Введённые данные будут потеряны, а процесс регистрации или восстановления пароля прервётся.',
            interrupt: 'Прервать',
            continue: 'Продолжить',
        },
        personalDataAgreement:
            'Я даю согласие на обработку моих персональных данных в соответствии с',
        personalDataPolicyLink: 'Политикой обработки персональных данных',
        personalDataAgreementAnd: 'и',
        personalDataConsentLink: 'согласием на обработку персональных данных',
        // GH-253: капча не загрузилась или её проверка устарела
        captcha: {
            loadFailed:
                'Капча не загрузилась. Отключите блокировщик рекламы или VPN и попробуйте снова',
            reloadCaptcha: 'Загрузить капчу заново',
            reloadPage: 'Обновить страницу',
            expired: 'Время проверки истекло, пройдите капчу ещё раз',
        },
        views: {
            email: 'Введите email',
            code: 'Введите код',
            password: 'Установите пароль',
            success: 'Успешно',
            emailSubtitle: 'Мы отправим код подтверждения на ваш email',
            codeSubtitle: 'Введите код, который мы отправили на ваш email',
            passwordSubtitle: 'Придумайте надежный пароль для вашего аккаунта',
            successSubtitle: 'Пароль успешно установлен',
        },
        errors: {
            userExists: 'Пользователь с таким email уже существует',
            userNotFound: 'Пользователь не найден',
            invalidEmail: 'Неверный формат email',
            captchaError: 'Не удалось проверить капчу, попробуйте ещё раз',
            invalidCode: 'Неверный код',
            invalidPassword: 'Пароль должен содержать минимум 8 символов',
            passwordsDontMatch: 'Пароли не совпадают',
            fillAllFields: 'Пожалуйста, заполните все поля',
            passwordSetError: 'Ошибка установки пароля',
            credentialsError: 'Неправильный логин или пароль',
            oauthError: 'Ошибка входа через сторонний провайдер',
            oauthNoEmail:
                'В вашем Яндекс ID нет почты. Добавьте её в настройках Яндекс ID или войдите по почте и паролю',
            unknownError: 'Неизвестная ошибка',
            // GH-302: nginx отвечает 429, когда входов или писем с адреса слишком много
            tooManyRequests: 'Слишком много попыток, попробуйте через минуту',
        },
    },
    loginModal: {
        submit: 'Войти',
        loginToProceed: 'Войдите, чтобы продолжить',
        description: 'Вы вышли из системы, поскольку срок вашей сессии истек.',
    },
    quota_definition: {
        '1': 'Слишком много сегментов',
        '2': 'Слишком много операторов экспоненты',
        '3': 'Слишком много символов',
        '4': 'Слишком много функций',
        '5': 'Слишком большие константы',
        '6': 'Превышено время выполнения программы',
    },

    // GH-394: загрузка файла с занятым именем
    upload_conflict: {
        title: 'Файл {file} уже есть',
        question: 'Заменить его новым или сохранить новый рядом как {copy}?',
        held: 'Файл держит непринятая правка агента, и заменить его нельзя: примите или отклоните правку. Новый файл можно сохранить рядом как {copy}.',
        replace: 'Заменить',
        replace_all: 'Заменить все ({count})',
        copy: 'Сохранить копию',
        cancel: 'Отмена',
    },

    filemanager: {
        title: 'Файлы',
        add: 'Добавить файл',
        dropzoneTitle: 'Переместите файл сюда',
        root_folder: 'Ваши файлы',
        drop_to_root: 'Переместить в ваши файлы',
        drop_to_folder: 'Переместить в папку ${path}',
        upload_target: 'Загрузка в: ${path}',
        delete: 'Удалить',
        edit: 'Редактировать',
        your_files: 'Ваши файлы',
        system_files: 'Системные файлы',
        create_folder: 'Новая папка',
        create_file: 'Создать файл',
        empty: 'Файлов пока нет',
        errors: {
            tooMuchFiles: 'Слишком много файлов для одного проекта.',
            sessionExpired: 'Сессия истекла',
            internalError:
                'Внутренняя ошибка.\nМы обязательно исправим ее в ближайшее время!',
            tooBigFile: 'Файл слишком большой',
            notSupported: 'Формат файла не поддерживается',
            zipArchive:
                'Это архив, в проект его не добавить. Проект из архива создаётся отдельно: «Мои проекты» → «Новый проект» → «Проект из архива»',
            notEnoughRights: 'Не хватает прав для просмотра проекта',
            notFound: 'Такого проекта не существует',
            noNetwork: 'Нет связи с сервером. Проверьте интернет и повторите',
            bad_name:
                'Название слишком длинное или содержит недопустимые символы',
            fileAlreadyExists: 'Файл с таким именем уже существует',
            rename_file_failed:
                'Не удалось переименовать файл. Попробуйте ещё раз',
            rename_folder_failed:
                'Не удалось переименовать папку. Попробуйте ещё раз',
            folder_locked:
                'Папка сейчас занята другой операцией. Попробуйте ещё раз чуть позже',
            delete_file_failed: 'Не удалось удалить файл. Попробуйте ещё раз',
            upload_failed: 'Не удалось загрузить файл. Попробуйте ещё раз',
            unreadable:
                'Браузер не смог прочитать файл. Скопируйте его в другую папку и выберите снова или откройте сайт в другом браузере',
            project_busy:
                'Файл {file} не загружен: проект занят сборкой или другой операцией. Попробуйте через минуту',
            closed_project: 'Проект закрыт. Если он ваш, войдите в аккаунт',
            file_not_saved:
                'Не удалось сохранить файл. Проверьте соединение и попробуйте ещё раз',
        },
    },
    share_modal: {
        title: 'Поделиться',
        private_access: 'Доступ только для меня',
        public_access: 'Доступ для всех',
        copy_link: 'Копировать ссылку для шаринга',
        link_copied: 'Ссылка скопирована в буфер обмена',
        copy_error: 'Не удалось скопировать ссылку',
    },
    delete_files_modal: {
        title: 'Вы удалили все ссылки на файлы из вашего кода. Хотите удалить следующие файлы из проекта?',
        // GH-298: крестик у файла над полем запроса агента
        agent_title: 'Удалить файл из проекта?',
        agent_file_used:
            'Файл используется в коде проекта. После удаления ссылки на него перестанут работать.',
        agent_file_unused:
            'Файл удалится из проекта, а не только из списка над полем запроса.',
        agent_irreversible: 'Вернуть файл будет нельзя.',
        delete: 'Удалить',
        cancel: 'Отмена',
    },
    privacy_policy_acceptance_modal: {
        title: 'Политика конфиденциальности',
        description_prefix:
            'Для продолжения работы с сайтом Labkeeper ознакомьтесь с ',
        privacy_policy: 'политикой конфиденциальности',
        description_middle: ' и примите ',
        personal_data_consent: 'согласие на обработку персональных данных',
        description_suffix: '.',
        accept: 'Принять',
        error: 'Не удалось сохранить принятие политики. Попробуйте ещё раз',
    },
    cross_border_consent_modal: {
        title: 'Передача данных в DeepSeek',
        consent_prefix: 'Я даю ',
        consent_link: 'согласие на трансграничную передачу',
        consent_suffix:
            ' вводимых мной данных в сервис DeepSeek для обработки запроса и генерации ответа',
        accept: 'Продолжить',
        cancel: 'Отмена',
    },
    wiki: 'wiki',
    readonly_public_project: 'Публичный проект, доступный только для чтения',
    clone: 'Клонировать',
    edit_copy: 'Редактировать копию',
    quota_modal: {
        title: 'Превышена квота',
        operations: {
            save_program:
                'Документ не сохранён: он вышел за квоту. PDF не соберётся, пока документ не сохранится.',
            save_file: 'Файл не сохранён в проекте.',
            create_project: 'Проект не создан.',
            clone_project: 'Копия проекта не создана.',
            import_project: 'Проект из архива не создан.',
            revert_change:
                'Правка агента не откачена: документ вышел бы за квоту.',
            agent: 'Агент остановился: следующая правка вышла бы за квоту. То, что он успел сделать до неё, сохранено.',
        },
        line: '{label}: {value} из {limit}',
        line_no_value: '{label}: не больше {limit}',
        line_no_limit: '{label}: {value}',
        kinds: {
            Segments: 'Сегментов в документе',
            Symbols: 'Символов в документе',
            ExponentOperation: 'Степень в вычислении',
            Tokens: 'Лексем в вычислении',
            PrimitiveFunctions: 'Вызовов функций в вычислении',
            MaximumConstant: 'Число в вычислении',
            TimeLimit: 'Время выполнения, с',
            MemoryLimit: 'Память при выполнении',
            GeneratedFiles: 'Файлов за один прогон',
            FileSize: 'Размер файла',
            FilesCount: 'Файлов в проекте',
            UnpackedArchive: 'Архив после распаковки',
            Projects: 'Проектов',
        },
        unknown_kind: 'Квота {kind}',
        no_details: 'Сервер не уточнил, какая квота превышена.',
        support: 'Квоту можно поднять: напишите нам, и мы её увеличим.',
        contact: 'Написать в поддержку',
        close: 'Понятно',
        reopen: 'Не сохранено: превышена квота. Нажмите, чтобы узнать подробности',
        bytes: { b: 'Б', kb: 'КБ', mb: 'МБ', gb: 'ГБ' },
        draft_subject: 'Поднять квоту',
        draft_intro: 'Здравствуйте! Прошу поднять квоту.',
        draft_project: 'Проект: {project}',
    },
    contact_modal: {
        button: 'Связаться с нами',
        title: 'Связаться с нами',
        subject: 'Тема',
        subject_placeholder: 'Кратко опишите тему',
        message: 'Сообщение',
        message_placeholder: 'Опишите ваш вопрос или предложение',
        send: 'Отправить',
        cancel: 'Отмена',
        warn: 'Заполните тему и сообщение',
        err: 'Не удалось открыть почтовый клиент',
        contact_form: 'Связаться с нами через форму',
        contact_email: 'Напишите нам на почту',
        agreement_prefix: 'Связываясь с нами, вы подтверждаете',
        privacy_policy: 'политику конфиденциальности',
        agreement_and: 'и',
        personal_data_consent: 'согласие на обработку персональных данных',
    },

    prompt_modal: {
        errors: {
            payment_required: 'Вам необходимо пополнить баланс токенов.',
        },
    },

    hunks: {
        accept: 'Принять',
        revert: 'Отклонить',
        accept_add: 'Принять и добавить',
        accept_all: 'Принять все',
        revert_all: 'Отклонить все',
        total_changes: 'Всего {n} изменений',
        new: 'new',
        deleted: 'удалено',
        collapse_bar: 'Свернуть плашку изменений',
        expand_bar: 'Развернуть плашку изменений',
        parameters_changed: 'Агент изменил параметры:',
        project_parameters_changed: 'Агент изменил параметры проекта:',
        project_parameters_badge: 'Агент изменил параметры проекта',
        parameter_yes: 'да',
        parameter_no: 'нет',
        errors: {
            accept_failed:
                'Не все изменения удалось принять, попробуйте ещё раз',
            revert_failed:
                'Не все изменения удалось отклонить, попробуйте ещё раз',
        },
    },

    // GH-398: старт без данных пользователя и страница ошибки
    startup_failure: {
        network:
            'Нет связи с сервером. Проверьте интернет и нажмите «Повторить».',
        error: 'Не удалось загрузить редактор. Нажмите «Повторить». Если не поможет, откройте сайт в окне без расширений браузера: их скрипты иногда ломают страницу.',
        retry: 'Повторить',
    },

    error_page: {
        title: 'Что-то пошло не так',
        description:
            'Мы уже получили отчёт об ошибке. Обновите страницу: обычно это помогает.',
        extensions:
            'Если ошибка повторяется, откройте сайт в окне инкогнито или отключите расширения браузера: их скрипты иногда ломают страницу.',
        reload: 'Обновить страницу',
        home: 'На главную',
    },

    contact_ok: 'Мы получили вашу обратную связь',
    contact_error: 'Произошла непредвиденная ошибка',
};
