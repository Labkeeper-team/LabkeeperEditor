import { Translations } from './index.ts';
import { CompileError } from '../../model/domain.ts';
export const en: Translations = {
    or: 'or',
    login: 'Login',
    exit: 'Exit',
    delete: 'Delete',
    run: 'Run',
    loading: 'Loading',
    yes: 'Yes',
    no: 'No',
    add_segment: 'Add code to run your program',
    no_comp_segment: 'Add computation segment to run',

    warning_dontuselongvarioables: 'Do not use long name variables',

    label_add_asciimath: 'Simple-formula',
    label_add_markdown: 'Markdown',
    label_add_markdown_short: 'MD',
    label_add_code: 'Computation',
    label_add_latex: 'Latex',
    label_add_more: 'Add',
    label_add_more_short: 'More',
    label_save_to_pdf: 'Save to PDF',
    save_pdf_help: {
        pdf_title: 'The PDF is ready',
        pdf: 'Open it and save it from the Share or Download menu.',
        pdf_in_app:
            'The site is open inside an app, and the file may not be saved. If the PDF does not open, copy the link and paste it into Safari or Chrome.',
        print_title: 'The document cannot be saved here',
        print_in_app:
            'The site is open inside an app that cannot print pages. Open the project in Safari or Chrome.',
        print_blocked:
            'The browser did not let the print window open. Allow pop-ups for the site and press Save PDF again.',
        open: 'Open PDF',
        copy: 'Copy link',
        link_copied: 'Link copied',
        copy_failed: 'Could not copy the link',
    },
    save_pdf_warning: {
        outdated_title: 'The document has changed since the last build',
        build_and_save: 'Build and save',
        save_as_is: 'Save as is',
        download_failed: 'Could not download the PDF, check the connection',
        title: 'The PDF was built with errors ({count}) and may be incomplete',
        first_error: 'First error',
        save_anyway: 'Save anyway',
        show_errors: 'Show errors',
        fix_with_agent: 'Fix with the agent',
    },
    label_problems: 'Problems',

    short_segment: {
        md: 'Markdown',
        computational: 'Computation',
        latex: 'Latex',
        asciimath: 'Simple-formula',
        mermaid: 'Mermaid',
        plantuml: 'PlantUML',
        drawio: 'draw.io',
    },

    segment_placeholder: {
        md: 'Markdown text: # Heading, **bold**, formula $x^2$',
        computational: 'Calculations, one per line, for example a = 2',
        latex: 'Text and LaTeX commands, for example \\section{Introduction}',
        asciimath: 'A formula, for example x^2 + y^2 = r^2',
        mermaid: 'Mermaid diagram code, for example:\nflowchart LR\n  A --> B',
        plantuml:
            'PlantUML diagram code, for example:\n@startuml\nA -> B\n@enduml',
        drawio: 'draw.io diagram XML: in diagrams.net choose Extras → Edit Diagram and paste the whole text here',
    },

    diagram: {
        loading: 'Drawing the diagram',
        failed: 'The diagram could not be drawn',
        bad_drawio_xml:
            'This is not draw.io diagram XML: mxfile or mxGraphModel is expected',
    },

    symbol_palette: {
        title: 'LaTeX symbols',
        search: 'Search: alpha, integral, leq',
        recent: 'Recent',
        nothing: 'Nothing found',
        need_cursor:
            'Put the cursor in a LaTeX or Markdown segment, the symbol goes there',
        close: 'Close',
        groups: {
            templates: 'Templates',
            greek: 'Greek',
            operators: 'Operators',
            relations: 'Relations',
            arrows: 'Arrows',
            other: 'Other',
        },
    },
    segment_type_notice: {
        text: 'This looks like LaTeX code, but the segment is “{type}”: in the document it turns into meaningless text. Make it a LaTeX segment?',
        convert: 'Make it LaTeX',
        markdown_text:
            'This looks like Markdown, but the segment is LaTeX: hashes and asterisks do not work here and the build will fail. Make it a Markdown segment?',
        markdown_convert: 'Make it Markdown',
        dismiss: 'Keep',
    },
    segment_error: {
        message: 'This segment could not be shown. Its text is safe',
        retry: 'Show again',
    },

    segment_divider: {
        add: 'Add',
        computation: 'Computation',
        markdown: 'Markdown',
        latex: 'Latex',
        asciimath: 'Simple-formula',
        mermaid: 'Mermaid',
        plantuml: 'PlantUML',
        drawio: 'draw.io',
    },
    latex_boundary: {
        header: 'LaTeX heading',
        footer: 'LaTeX footer',
        insert_hint: 'Click to insert an editable segment',
    },

    entry_point: {
        label: 'Entry point',
        segments: 'Segments (program.json)',
        main_icon: 'Main file: the PDF is built from it',
        make_main: 'Make main',
        segments_note:
            'The PDF is built from {file}, the text of the segments does not get into it',
        open_file: 'Open the file',
        build_segments: 'Build the segments',
        open_segments: 'Open the segments',
        upload_offer: '{file} is a whole document. Build the PDF from it?',
        built_from: 'The PDF is built from {file}',
        change: 'Change',
        not_saved:
            'The changes are not saved, the PDF would be built from the old text',
        try_again: 'Try again',
        to_pdf_segments: 'The text of the segments does not get into the PDF',
        to_pdf_nothing: 'Open a file or the segments first',
        load_failed: 'Could not load the main file {file}',
        sign_in_to_view: 'Sign in to view the source code',
        sign_in: 'Sign in',
        pdf_not_built: 'The PDF has not been built yet',
        delete_main:
            '{file} is the main file, the PDF is built from it. Choose another entry point in the project settings first',
        rename_main:
            '{file} is the main file and has to keep the .tex extension. Choose another entry point in the project settings first',
        name_taken:
            'The name program.json is taken: it stands for the segments of the project',
        revert_conflict:
            'Some changes could not be reverted: the project would be left without its main file. Choose the entry point in the project settings and try again',
        export_conflict:
            'The project already has its own main.tex, and a LaTeX archive of the segments creates a file with the same name. Make main.tex the main file or rename it',
        file_gone: 'The file {file} is no longer in the project',
        change_failed: 'Could not change the entry point, please try again',
        close: 'Close',
    },
    tex_entry_note: {
        full_document:
            'The PDF is built from the segments, and this file is a whole document with its own preamble: {input} cannot include it. Make it the main file.',
        full_document_preamble:
            'This file has {class} but no {begin}: it is a preamble without text, and {input} cannot include it. Add the text and make the file the main one.',
        full_document_not_tex:
            'The PDF is built from the segments, and this file is a whole document with its own preamble: {input} cannot include it. Only a .tex file can be the main one: rename this file.',
        full_document_not_tex_preamble:
            'This file has {class} but no {begin}: it is a preamble without text, and {input} cannot include it. Only a .tex file can be the main one: add the text and rename the file.',
        part_document_end:
            'The file has {end}: nothing that follows {input} in the segments gets into the PDF. Remove this line.',
        part_packages:
            'The file has {package}, but packages are loaded in the preamble, before {begin}. Move this line there.',
        not_included:
            'The PDF is built from the segments, and they do not include this file. A line {input} in a segment adds it to the document.',
        include: 'Include',
        include_hint: 'Add {input} at the end of the document',
    },

    interface_tour: {
        label: 'Interface tour',
        info_history_button:
            'History buttons are necessary to navigate to older versions of the code',
        info_computed_segment:
            'Add segments with computations, Markdown text, formulas, and diagrams.',
        info_project_settings:
            'Configure your project by selecting from the available options',
        info_run:
            'Build the document or run computations. The result appears in the preview panel.',
        info_result:
            'View the finished document: a PDF or rendered text, formulas, graphs, and diagrams.',
        info_pdf:
            'If you want to save or print the computation results, you can convert them to a PDF.',
        info_error: 'A list of errors found in your code during compilation.',
        info_add_markdown:
            'You can add a segment with markdown text.\nVariable values can also be inserted using ${NAME}.',
        info_canvas:
            'This is where the segments that make up your program are located.',
        info_mobile_navigation:
            'Switch between the available project sections using this menu. The options depend on the project mode.',
        info_agent_prompt: 'Describe a task or ask the agent a question',
        info_agent_files:
            'Upload project files for the agent to use in its work. Sign in to upload files.',
        info_agent_settings: 'Adjust the agent settings to suit your tasks.',
        info_enter_agent_mode:
            'Open agent mode to create a document with AI: describe what you need, and the agent will prepare the text and formatting.',
        info_leave_agent_mode:
            'Return to the full layout with the code editor, project files, and preview.',
    },
    label_no_result_part1: 'Add the code or markdown',
    label_no_result_part2: 'and click "RUN"', //Add the code or markdown and click "RUN"
    delete_modal: 'Are you sure want to delete',
    new_project: {
        title: 'New project',
        back: 'My projects',
        name: 'Project name',
        project_type: 'Project type',
        type_latex: 'LaTeX',
        type_latex_hybrid: 'Hybrid LaTeX',
        type_latex_hybrid_hint:
            'A document made of segments: combine Markdown and LaTeX and insert computations into the document',
        type_latex_classic: 'Classic LaTeX',
        type_latex_classic_hint:
            'A regular LaTeX project: you write the code in main.tex and control the preamble yourself. You can add other .tex files, images and styles',
        type_markdown: 'Markdown',
        type_markdown_hint:
            'Segments turn into Markdown and render right in the browser. Fast, but complex LaTeX looks simpler',
        type_from_template:
            'The type comes with the template. To choose it yourself, pick an empty project',
        type_from_archive:
            'The type comes with the archive. To choose it yourself, pick an empty project',
        template: 'Start from',
        empty_project: 'Empty project',
        empty_project_hint: 'A blank page of the chosen type',
        archive: 'Project from an archive',
        archive_hint:
            'A Labkeeper export zip or an archive with a LaTeX document',
        archive_choose: 'Upload an archive',
        archive_replace: 'Another archive',
        archive_remove: 'Remove',
        all_templates: 'All templates',
        categories: {
            labs: 'Lab reports',
            diploma: 'Theses',
            cv: 'Resume / CV',
        },
        templates_loading: 'Loading templates…',
        templates_error: 'Could not load templates',
        templates_retry: 'Try again',
        template_page: 'About the template',
        agent_mode: 'Open in agent mode',
        agent_mode_hint: 'Describe the document and the agent will build it',
        create: 'Create project',
        creating: 'Creating…',
        error: {
            empty_name: 'Please input the project name',
            too_many_projects: 'Too many projects',
            quota_exceeded: 'Quota exceeded, see the details in the window',
            template_unavailable:
                'This template is unavailable now, please pick another one',
            archive_invalid:
                'This is not a project archive: use a Labkeeper export zip or an archive with a LaTeX document',
            archive_too_many_files: 'The archive has too many files',
            archive_too_big: 'The archive or a file in it is too large',
            archive_network:
                'No connection to the server, the archive was not uploaded. Check your internet connection and try again',
            failed: 'Could not create the project, please try again',
        },
    },
    rounding_mode: {
        label: 'Rounding mode',
        without_round: 'Without rounding',
        first_digit: 'First significant digit of the error',
        five_digits: 'Five digits',
        one_digit: 'One digit',
        two_digits: 'Two digits',
        three_digits: 'Three digits',
        two_meaning_digits: 'Two significant digits of the error',
        three_meaning_digits: 'Three significant digits of the error',
    },
    pdf_warnings: {
        title: 'Warnings',
        place_file: '{file}, line {line}',
        text_outside_page:
            'Some text runs past the edge of the page{places} and is cut off in the PDF. Check wide tables, formulas and long lines without spaces.',
        unresolved_reference:
            'Reference {keys} was not found. The PDF shows `[?]` or `??` instead.',
        unresolved_references:
            'References {keys}{places} were not found. The PDF shows `[?]` or `??` instead.',
        unresolved_reference_unknown:
            'A reference was not found{places}. The PDF shows `[?]` or `??` instead.',
        missing_character:
            'Some characters did not make it into the PDF{places}: the document font does not have them.',
    },
    // GH-439: `backticks` mark code, characters and package names, shown in monospace
    latex_hints: {
        place: 'segment {segment}, line {line}',
        place_first: 'first at segment {segment}, line {line}',
        more_chars: ' and {count} more',
        bracket_after_line_break:
            'LaTeX reads the `[` right after `\\\\` as the size of a gap ({place}), so the line disappears. Write `\\\\{}[`.',
        tikz_package_missing:
            'A TikZ picture needs `\\usepackage{tikz}` in the preamble ({place}). Without it the PDF shows the code.',
        text_after_end_document:
            'Text after `\\end{document}` ({place}) will not get into the PDF. If the project holds two documents, keep one preamble and one `\\end{document}`.',
        foreach_in_axis:
            '`\\foreach` with `\\pgfmathsetmacro` does not work inside `axis` ({place}). Use `\\pgfplotsinvokeforeach` or plain numbers.',
        asbuk_counter:
            '`enumitem` does not know the `\\asbuk*` counter ({place}). Declare it in the preamble: `\\AddEnumerateCounter{\\asbuk}{\\@asbuk}{б}`.',
        unclosed_environment:
            'The `{environment}` environment is not closed ({place}). Add `\\end{{environment}}`.',
        cyrillic_index:
            'Cyrillic letters in a formula index ({place}) break the pdfLaTeX build or disappear from the PDF. Wrap them in `\\text{}`: `x_{\\text{в}}`.',
        non_breaking_spaces:
            'The code has non-breaking spaces from copied text: {count} ({place}). They break commands.',
        text_before_begin_document:
            'Text or a picture stands before `\\begin{document}` ({place}). Move it below: only `\\documentclass`, `\\usepackage` and settings go above.',
        package_without_preamble:
            '`\\usepackage` works only in the preamble. Click the "LaTeX heading" card above the segments and add the package before `\\begin{document}`.',
        preamble_in_body:
            'Preamble commands come after `\\begin{document}` ({place}). A segment seems to hold a whole document: keep one preamble at the start of the project.',
        fix_escape_bracket: 'Put \\\\{} before [',
        fix_add_tikz: 'Add \\usepackage{tikz}',
        fix_add_asbuk_counter: 'Add to the preamble',
        fix_wrap_cyrillic_index: 'Wrap indexes in \\text{}',
        fix_replace_nbsp: 'Replace with ordinary spaces',
        command_already_defined:
            'A package already defines `{commands}` ({place}). Replace `\\newcommand` with `\\renewcommand` or give your command another name.',
        amssymb_conflict:
            '`newtxmath` already has the `amssymb` symbols ({place}). Remove `\\usepackage{amssymb}`.',
        math_in_macro:
            'The command `{commands}` holds a formula but is used in plain text ({place}). Wrap its body in `\\ensuremath{…}`: then it works both in text and in formulas.',
        math_command_in_text:
            'The formula command `{command}` stands in plain text ({place}). Put it inside `$…$`.',
        fix_renewcommand: 'Replace with \\renewcommand',
        fix_remove_amssymb: 'Remove amssymb',
        fix_ensuremath: 'Wrap in \\ensuremath',
        cyrillic_without_t2a:
            'The preamble does not load Cyrillic ({place}), so Russian letters cause errors. Add `\\usepackage[T2A]{fontenc}`, `\\usepackage[utf8]{inputenc}` and `\\usepackage[english,russian]{babel}`.',
        inputenc_not_utf8:
            'The preamble sets the `{command}` encoding ({place}), but the document is stored in `utf8`, so letters are read wrong.',
        fix_use_utf8: 'Replace with utf8',
        unicode_character:
            'pdfLaTeX cannot print {chars} ({place}). Use LaTeX commands instead or switch to XeLaTeX.',
        unicode_character_partly:
            'pdfLaTeX cannot print some characters ({place}). Use LaTeX commands instead, and fix {unknown} by hand or switch to XeLaTeX.',
        unicode_character_no_button:
            'pdfLaTeX cannot print {chars} ({place}). Fix them by hand or switch to XeLaTeX.',
        unicode_character_pdflatex:
            'pdfLaTeX cannot print {chars} ({place}). Use LaTeX commands instead.',
        unicode_character_partly_pdflatex:
            'pdfLaTeX cannot print some characters ({place}). Use LaTeX commands instead, and fix {unknown} by hand.',
        unicode_character_no_button_pdflatex:
            'pdfLaTeX cannot print {chars} ({place}). Replace them by hand with a LaTeX command or a similar sign.',
        unicode_emoji_removed: 'Emoji will be removed.',
        double_superscript:
            "LaTeX takes the prime after a power for a second power ({place}). Put `{}` between them: `10^{-5}{}''`.",
        listing_unicode:
            'Under pdfLaTeX, `listings` cannot print {chars} in a listing ({place}). Special hyphens and quotes can become plain ones, and Cyrillic can be described for `listings`.',
        file_not_found:
            'The file `{file}` is not in the project ({place}). Upload it under the same name or check the name in the code.',
        unknown_environment:
            'There is no `{environment}` environment ({place}). Check the name or load the package that defines it.',
        font_without_cyrillic:
            'The document font has no Cyrillic letters, and XeLaTeX skips them. Set a font with Cyrillic: `\\setmainfont{CMU Serif}`, and `\\setmonofont{CMU Typewriter Text}` for code.',
        fix_add_cyrillic_encoding: 'Add to the preamble',
        fix_replace_unicode: 'Replace the characters',
        fix_double_superscript: 'Put {} before the prime',
        fix_listings: 'Fix the listings',
        fix_open_files: 'Open files',
        fix_rename_environment: 'Replace with {suggestion}',
        fix_set_cyrillic_fonts: 'Set the fonts',
        back_to_pdflatex:
            'The preamble is written for pdfLaTeX, and Cyrillic letters disappear in XeLaTeX. Switch back to pdfLaTeX.',
        polyglossia_with_pdflatex:
            '`polyglossia` works only in XeLaTeX ({place}), while the rest of the preamble is written for pdfLaTeX. Replace `polyglossia` with `babel`.',
        fix_use_pdflatex: 'Switch back to pdfLaTeX',
        fix_replace_polyglossia: 'Replace with babel',
        rule_outside_table:
            '`\\hline`, `\\midrule` and `\\specialrule` work only inside a table ({place}). `\\noindent\\rule{\\linewidth}{0.4pt}` draws a full-width line.',
        centering_in_table:
            '`\\centering` in a table cell changes the meaning of `\\\\`, so the row never ends ({place}). Put `\\arraybackslash` after it.',
        unbalanced_braces:
            'A brace has no pair: an extra `}` or an unclosed `{` ({place}). Check the lines with `%`: a comment may have taken the brace.',
        package_missing:
            'The `{package}` package is needed ({place}). Add `\\usepackage{{package}}` to the preamble.',
        fix_close_environment: 'Add \\end{{environment}}',
        fix_replace_file_name: 'Replace with {suggestion}',
        fix_add_arraybackslash: 'Add \\arraybackslash',
        fix_add_package: 'Add \\usepackage{{package}}',
        truncated_code:
            'The code seems to be copied only in part ({place}): the `{environment}` environment is not closed and the last line is cut off. Paste the whole code.',
        cyrillic_label:
            '`label=` has a Russian letter `{command}` instead of a command ({place}), so the item letters are gone. Items а) б) в) need `label=\\asbuk*)`.',
        fix_use_asbuk: 'Replace with \\asbuk*',
        full_document_input:
            'The file `{file}` has a preamble ({place}), and `\\input` includes only text. Make it the main file or keep in it only what stands between `\\begin{document}` and `\\end{document}`, without `\\usepackage`.',
        included_end_document:
            'The file `{file}` has `\\end{document}` ({place}): nothing after the point where it is included gets into the PDF. Remove this line from the file.',
        empty_document:
            'The segments are empty, so the PDF comes out blank. Open the file `{file}`: above it you can include it in the segments or make it the main file.',
        fix_open_file: 'Open {file}',
        unclosed_math:
            'A formula is opened with `$` but not closed ({place}). Add the second `$`: without it the formulas below break too.',
        unescaped_underscore:
            'LaTeX takes `_` in plain text for an index ({place}). In text write `\\_`.',
        script_outside_math:
            'Indexes and powers work only in a formula ({place}). Instead of `{command}` write `{suggestion}`.',
        fix_wrap_scripts: 'Wrap in $…$',
        ampersand_in_text:
            '`&` separates table columns ({place}). In plain text write `\\&`.',
        fix_escape_ampersand: 'Replace with \\&',
        blank_line_in_math:
            'A blank line inside a formula cuts it off ({place}). Remove blank lines from `equation`, `align` and other formulas.',
        table_colors_package:
            '`\\rowcolor`, `\\cellcolor` and `\\columncolor` ({place}) need the `table` option of `xcolor` or the `colortbl` package.',
        fix_escape_underscore: 'Replace with \\_',
        fix_remove_blank_lines_in_math: 'Remove blank lines',
        fix_add_xcolor_table: 'Add the table option to xcolor',
        input_parentheses:
            '`\\input` and `\\include` take the file name in curly braces ({place}): `\\input{chapter}`.',
        image_input:
            'The file `{file}` is a picture, and `\\input` includes only text ({place}). A picture is inserted with `\\includegraphics{{file}}`.',
        fix_input_to_includegraphics: 'Replace with \\includegraphics',
        tag_outside_display:
            '`\\tag` works only in a formula on its own line ({place}), not in `$…$`. Wrap the formula in `\\[…\\]` or `equation`.',
        babel_luatex_options:
            'The `babel` options `bidi=basic` and `onchar` ({place}) exist only in LuaLaTeX. Remove them: Russian and English do not need them.',
        truncated_document:
            'The code seems to be copied only in part ({place}): the last line is cut off. Paste the whole code.',
        fix_input_braces: 'Replace the brackets with {}',
        fix_remove_babel_luatex_options: 'Remove LuaLaTeX options',
        // GH-384, GH-387, GH-389, GH-396, GH-397
        tikz_library_missing:
            'The picture needs the TikZ library `{package}` ({place}). Add it to the list: `\\usetikzlibrary{…,{package}}`.',
        fix_add_tikz_library: 'Add {package} to \\usetikzlibrary',
        macro_parameter_without_arguments:
            'The command `{command}` uses `#{count}`, but the number of arguments is not set ({place}). Write `\\newcommand{{command}}[{count}]{…}`.',
        fix_add_macro_arguments: 'Add [{count}]',
        tikz_circle_command:
            'TikZ has no `\\circle` command ({place}). A circle is drawn like this: `\\draw (0,0) circle (1cm);`',
        tikz_missing_semicolon:
            '`{command}` has no semicolon at the end ({place}).',
        tikz_empty_coordinate:
            'The brackets `()` hold no coordinate ({place}). Put one in, for example `(1,0)`, or remove the brackets.',
        tikz_missing_point:
            'There is no point after `--` ({place}). Add a coordinate or remove the extra `--`.',
        command_typo:
            'There is no `{command}` command ({place}). Maybe it is a typo in `{suggestion}`.',
        fix_replace_command_typos: 'Replace with {suggestion}',
        numero_command:
            'The document has no `\\No` command ({place}), so the number sign is missing from the PDF. Type the `№` sign itself.',
        fix_replace_numero: 'Replace with №',
        unsupported_font_size:
            'The `{package}` class does not know the size `{command}` and prints `10pt` ({place}). The `{suggestion}` class has this size.',
        fix_use_ext_class: 'Replace with {suggestion}',
        combining_mark:
            'The letter with a mark {chars} ({place}) is not printed in pdfLaTeX or XeLaTeX. Replace it with a math command: `p̄` is `$\\bar{p}$`.',
        combining_mark_no_button:
            'The letter with a mark {chars} ({place}) is not printed in pdfLaTeX or XeLaTeX. Replace it by hand with a math command, for example `$\\bar{p}$`.',
        missing_glyph:
            'The document font has no {chars} ({place}), and XeLaTeX skips them. Use LaTeX commands instead.',
        missing_glyph_partly:
            'The document font has no glyphs for some characters ({place}), and XeLaTeX skips them. Use LaTeX commands instead, and fix {unknown} by hand or set another font.',
        missing_glyph_no_button:
            'The document font has no {chars} ({place}), and XeLaTeX skips them. Fix them by hand or set another font.',
        command_package_missing:
            'The `{command}` command needs the `{package}` package ({place}). Add `\\usepackage{{package}}` to the preamble.',
        local_file_path:
            'The path `{file}` points to your computer ({place}), but the document is built on the server. Upload the file to the project and use just its name: `{suggestion}`.',
        program_code_in_latex:
            'This looks like program code, not LaTeX ({place}). To show it in the document, wrap it in `\\begin{verbatim}…\\end{verbatim}`. Calculations go to a computation segment.',
        percent_comment:
            'A comment starts after `%` ({place}), so the end of the line is missing from the PDF. A percent sign is written `\\%`.',
        fix_escape_percent: 'Replace with \\%',
        straight_quotes_russian:
            'Straight quotes `"` are special in a Russian document ({place}): they eat spaces and break the table of contents. Write `<<…>>` or «…».',
        fix_replace_straight_quotes: 'Replace with <<…>>',
        macro_missing_arguments:
            'The command `{command}` takes {count} arguments but got {passed} ({place}). Add the missing ones in braces.',
        // GH-424, GH-408, GH-416
        blank_line_in_setup:
            'A blank line inside `{command}{…}` cuts the settings off ({place}). Remove the blank lines between the braces.',
        fix_remove_blank_lines_in_setup: 'Remove blank lines',
        unclosed_display_math:
            'A formula is opened with `\\[` but not closed ({place}), and LaTeX reads everything below as a formula. Add `\\]`.',
        fix_close_display_math: 'Add \\]',
        missing_documentclass:
            'The document has no `\\documentclass`. It must be the first line, since the segments have their own `\\begin{document}`.',
        fix_add_documentclass: 'Add \\documentclass',
        missing_begin_document:
            'The document has no `\\begin{document}`. Put it after the preamble, then the text and `\\end{document}`.',
        two_documentclass:
            'The code has two `\\documentclass` lines, the second one is here: {place}. The document seems to be pasted twice, keep one.',
        fix_move_text_below_header: 'Move the text to the segment below',
        preamble_below_text:
            'The preamble stands below the text ({place}). Move segment {segment} to the top.',
        fix_move_preamble_up: 'Move the preamble to the top',
        unknown_command_in_preamble:
            'The loaded packages have no `{command}` command ({place}). Remove the line or load the class or package that defines it.',
        line_break_without_line:
            '`{command}` stands at the start of a paragraph, so there is no line to break ({place}). Remove it, and use `\\medskip` for a gap.',
        fix_remove_line_break: 'Remove {command}',
        tag_in_inner_environment:
            '`\\tag` does not work inside `{environment}` ({place}): only the whole formula has a number. Move it after `\\end{{environment}}`. If every line needs a number, use `align`.',
        fix_move_tag_out: 'Move \\tag after \\end{{environment}}',
        // GH-415, GH-432, GH-433
        nested_display_math:
            'The `{environment}` environment starts a formula itself. Remove `{command}` around it ({place}).',
        fix_remove_outer_math: 'Remove {command}',
        display_math_in_formula:
            'The `{environment}` environment starts a formula itself and does not work inside another one ({place}). Replace it with `{suggestion}`.',
        text_before_item:
            'Text stands before the first `\\item` ({place}). Move it above `\\begin{{environment}}` or start it with `\\item`.',
        list_without_items:
            'The `{environment}` list has no `\\item` ({place}). Start every item with it.',
        digit_in_command_name:
            'A command name can hold only letters ({place}). Instead of `{command}` call it, for example, `{suggestion}`.',
        too_many_columns:
            'This table row has {passed} cells, but the table is declared with {count} columns ({place}). Add a column to the declaration or remove the extra `&`.',
        frame_needs_fragile:
            'The slide has a parameter like `#1`, and beamer accepts it only with the `fragile` option ({place}).',
        fix_add_fragile: 'Add [fragile]',
        math_dollar_in_macro:
            'The command `{commands}` holds `$…$` ({place}), so inside a formula it closes that formula. Replace `$…$` with `\\ensuremath{…}`.',
        fix_dollars_to_ensuremath: 'Replace with \\ensuremath{…}',
        dvips_option:
            'The `dvips` option is only for the old DVI build and breaks pdfLaTeX ({place}). Remove it.',
        dvips_option_file:
            'The style `{file}` is written for the old DVI build. Remove the `dvips` option in it.',
        dvips_option_unknown:
            'One of the document styles is written for the old DVI build. Remove the `dvips` option in it.',
        fix_remove_dvips: 'Remove dvips',
        display_math_in_box:
            'A formula cannot start with `$$` inside `\\fbox` ({place}). A frame around a formula is drawn with `\\[ \\boxed{…} \\]`.',
        fix_fbox_to_boxed: 'Replace with \\boxed{…}',
        // GH-458, GH-462, GH-457, GH-459, GH-406
        truncated_code_no_end:
            'The code seems to be copied only in part ({place}): the `{environment}` environment is not closed and there is no `\\end{document}` at the end. Paste the whole code.',
        truncated_start:
            'The code seems to be copied without its beginning: `\\end{{environment}}` has no `\\begin{{environment}}` ({place}). Paste the whole code.',
        function_in_script:
            'A power or an index made of `{command}` needs braces ({place}): `{suggestion}`.',
        fix_brace_scripts: 'Add {}',
        extra_brace_in_math:
            'The formula has an extra brace `}` ({place}), the last one here: `{command}`. Remove it.',
        code_line_break:
            '`\\n` is a line break from program code, LaTeX has no such command ({place}). To print it, write `\\textbackslash n`.',
        fix_escape_code_escapes: 'Replace with \\textbackslash n',
        empty_check_in_table:
            'The empty argument check `{command}` breaks the table: `&` separates columns there ({place}). Replace the check with `{suggestion}`.',
        fix_replace_empty_check: 'Replace the check',
        bibliography_style_missing:
            'The bibliography style is not set ({place}). Put `\\bibliographystyle{{suggestion}}` before `\\bibliography`.',
        fix_add_bibliography_style: 'Add \\bibliographystyle{{suggestion}}',
        nested_frame:
            'A slide starts inside another slide. The outer one is opened here: {place}. Close it with `\\end{frame}` before the next `\\begin{frame}`.',
        stress_mark:
            'The stress mark over a Russian letter was copied as a separate character ({place}), and LaTeX does not print it. Use a command: `{suggestion}`.',
        straight_quotes_in_code:
            'Straight quotes `"` are special in a Russian document, and inside `\\texttt` they swallow the characters next to them ({place}). Write `\\textquotedbl{}`.',
        fix_replace_code_quotes: 'Replace with \\textquotedbl{}',
        file_in_folder:
            'The file `{file}` is in the `{folder}` folder ({place}). Write the path with the folder: `{suggestion}`.',
        file_in_root:
            'The file `{file}` is not in this folder, it is in the root of the project ({place}). Write just its name: `{suggestion}`.',
        markdown_in_latex:
            'This looks like Markdown ({place}): hashes and asterisks do not work in LaTeX. In a Markdown segment this text will build.',
        fix_make_markdown: 'Make it a Markdown segment',
    },
    latex_compiler: {
        label: 'LaTeX compiler',
        pdflatex: 'pdfLaTeX',
        pdflatex_hint:
            'The classic engine. Cyrillic via T2A, TeX Live fonts. Fits most documents',
        xelatex: 'XeLaTeX',
        xelatex_hint:
            'Unicode and system fonts via fontspec: Turkish, Arabic and other scripts, your own TTF/OTF',
        requires_xelatex: 'The document requires XeLaTeX',
        switch_to_xelatex: 'Switch to XeLaTeX',
    },
    label_syntax_highlight: 'Syntax highlighting',
    label_autocompilation: 'Autocompilation',

    placeholder_search: 'Enter text to search',
    projects: {
        label: 'Projects',
        title: 'Title',
        last_modified: 'Modified',
        add: 'Add',
        search_placeholder: 'Search by name or tag',
        created: 'Created',
        sort_az: 'A to Z',
        sort_za: 'Z to A',
        type: 'Type',
        access: 'Access',
        public: 'Public',
        private: 'Private',
        all: 'All',
        tags: 'Tags',
        no_tags: 'No tags',
        shown: '${shown} of ${total}',
        no_matches: 'No projects match the filters',
        reset_filters: 'Reset filters',
        empty_title: 'No projects yet',
        empty_text:
            'Create a project from scratch, from a template or from an archive',
        link_copied: 'Link copied',
        duplicated: 'Copy of the project created',
        actions: {
            menu: 'Project actions',
            open_new_tab: 'Open in new tab',
            rename: 'Rename',
            edit_tags: 'Tags…',
            duplicate: 'Make a copy',
            make_public: 'Make public',
            make_private: 'Make private',
            copy_link: 'Copy link',
            download: 'Download archive',
            delete: 'Delete',
        },
        sidebar: {
            all_projects: 'All projects',
            public_projects: 'Public',
            private_projects: 'Private',
            new_tag: 'New tag',
            edit_tag: 'Edit tag',
            tag_menu: 'Tag actions',
            edit: 'Edit',
            tag_name: 'Name',
            tag_color: 'Color',
            // названия образцов для экранного диктора, по порядку палитры
            tag_color_names: {
                blue: 'Blue',
                green: 'Green',
                yellow: 'Yellow',
                red: 'Red',
                purple: 'Purple',
                teal: 'Teal',
                orange: 'Orange',
                gray: 'Gray',
                own: 'Own tag color',
            },
            tag_projects: 'Projects',
            tag_projects_hint:
                'Tags are stored in projects, so pick at least one',
            tag_exists: 'A tag with this name already exists',
            delete_tag_confirm:
                'Remove the tag "${name}" from all projects? The projects themselves stay.',
        },
        tags_modal: {
            title: 'Project tags',
            add_placeholder: 'New tag',
            add: 'Add',
            empty: 'The project has no tags yet',
            suggestions: 'Your tags',
            save: 'Save',
            cancel: 'Cancel',
            duplicate: 'The project already has this tag',
            limit: 'A project can have at most ${max} tags',
        },
        errors: {
            empty_name: 'The name must not be empty or consist only of spaces.',
            sessionExpiredReload: 'Session expired. Please reload the page',
            tags_failed: 'Could not save the tags',
            visibility_failed: 'Could not change the access',
            duplicate_failed: 'Could not copy the project',
            duplicate_tags_failed:
                'The copy was created, but its tags could not be copied',
            download_failed: 'Could not download the archive',
            rename_failed: 'Could not rename the project',
            rename_busy:
                'The agent is working on the project. Try renaming it in a few seconds',
            delete_failed: 'Could not delete the project',
            copy_link_failed: 'Could not copy the link',
            project_busy:
                'The project is busy right now. Try again in a minute',
        },
    },
    segment: {
        code: 'code',
        markdown: 'markdown',
        visible: 'Visible',
        hide_assignment_with_values: 'Hide a formula with substituted numbers',
        hide_array: 'Hide array',
        hide_general_formula:
            'Hide the general partial differential error formula',
        hide_infl_assignment: 'Hide the error formula',
        hide_infl_assignment_with_values:
            'Hide the error formula with substituted numbers',
        errors: {
            project_busy:
                'The file {file} is not inserted: the project is busy with a build or another operation. Paste it again in a minute',
            image_moved_out_of_preamble:
                'An image cannot go into the preamble, before \\begin{document}: the build would fail. It was placed right after \\begin{document}',
            non_authorized_paste_file: 'Sign in to upload files to the project',
            file_uploaded_to_project:
                'The file {file} is uploaded to the project: LaTeX will find it by name',
            non_authorized_paste_image: 'You need authorize to paste images',
            paste_file_not_supported:
                'Files cannot be pasted into a ${replace1} segment. Images and files go into Markdown, Latex and Computation segments',
            paste_file_unsupported:
                'The file ${file} cannot be pasted into a ${segment} segment: it takes ${allowed}. Add other files in the file manager',
            paste_file_kinds: {
                image: 'images',
                csv: '.csv tables',
                tex: '.tex files',
                project_file: 'LaTeX classes and packages (.cls, .sty, .bib)',
                and: ' and ',
            },
            paste_tex_markdown_project:
                'A .tex file is included only in a LaTeX project. Change the project type in the settings above the segments',
        },
        latex: 'latex',
        asciimath: 'simple-formula',
        no_computation_result: 'No computation result',
        run_to_view: 'Press the run button to see computations',
        hide_assignment: 'Hide the main formula used for calculations',
        hide_value: 'Hide the final numeric result',
        hide_infl: 'Hide the final error result',
    },

    instructions: {
        adding_segment: 'Adding a segment',
        label: 'Instructions',
    },

    viewer: {
        no_pdf: 'Click the "Run" button to display the PDF file.',
        compiling: 'Building the document…',
        pdf_loading: 'Loading PDF…',
        agent_marks_loading: 'Marking agent edits…',
        agent_mark_hint:
            'Not part of the PDF: this marks an agent edit. Click to open it in the editor',
        mode: {
            label: 'Project type',
            markdown: 'markdown',
            latex: 'latex',
        },
    },
    synctex: {
        to_pdf: 'Go to PDF',
        to_editor: 'Go to source',
        errors: {
            no_pdf: 'Compile the project to sync with the PDF.',
            no_cursor: 'Place the cursor in a segment or file first.',
            no_pdf_selection: 'Click in the PDF to choose a position.',
            failed: 'Could not sync position. Recompile and try again.',
            locked: 'The PDF is being processed. Please try again shortly.',
            missing:
                'There is no compiled PDF. Compile the project and try again.',
            rebuild_to_editor: 'To go to the code, build the project again',
            rebuild_to_pdf: 'To go to the PDF, build the project again',
        },
    },
    header_menu: {
        menu: 'Menu',
        templates: 'Templates',
        privacy_policy: 'Privacy policy',
        tokens: 'Tokens',
        top_up_balance: 'Top up balance',
        about: 'About us',
        contact_us: 'Contact us',
        my_projects: 'My projects',
        logout: 'Log out',
        logout_confirmation: 'Are you sure you want to log out?',
        share: 'Share',
        language: 'Language',
        change_language_to: 'Switch language to {language}',
        github: 'GitHub',
    },
    hotkeys: {
        open: 'Keyboard shortcuts',
        title: 'Keyboard shortcuts',
        slide_more: 'More in the help menu:',
        sections: {
            project: 'Project',
            editing: 'Editing',
            chat: 'Agent chat',
        },
        actions: {
            search_open: 'Search in segments',
            search_step: 'Next and previous match',
            file_manager: 'Show or hide files',
            sync_to_pdf: 'From code to PDF',
            sync_to_editor: 'From PDF to code',
            segment_step: 'Previous and next segment',
            add_latex: 'Add a LaTeX segment',
            compile: 'Build the project',
            send_errors_to_agent: 'Send errors to the agent',
            viewer_pdf: 'Final document',
            viewer_chat: 'Agent chat',
            agent_mode: 'Agent mode',
            save: 'Build the project, save an open file',
            undo: 'Undo',
            redo: 'Redo',
            escape: 'Close the search, a panel or a window, go back to the main screen',
            chat_send: 'Send the request',
            chat_newline: 'New line',
            chat_mode: 'Agent or Ask mode',
        },
    },
    project_export: {
        label: 'Export',
        labkeeper: 'Labkeeper archive',
        labkeeper_hint:
            'A copy of the project as it is: segments, settings and your files',
        tex: 'LaTeX archive',
        tex_hint:
            'main.tex made of all segments, your files and the result images. It builds in any LaTeX editor, Overleaf for example. Before the export the project runs like with the Run button and spends tokens',
        tex_main_hint:
            'Your files under their own names and the images made by the segments. The main file is {file}, there is no generated main.tex in the archive. It builds in any LaTeX editor, Overleaf for example. Before the export the project runs like with the Run button and spends tokens',
        preparing: 'Preparing the archive…',
        program_errors:
            'The program has errors, the LaTeX archive was not built. They are shown in the problems list',
        tex_latex_only:
            'A LaTeX archive is built only from a LaTeX project. Switch the project type to LaTeX in this menu',
        manifest_name_taken:
            'The name project.json is taken: the project archive keeps the project description under it. Give the file another name',
        manifest_name_note:
            'The name {file} is taken: the project archive keeps the project description under it. The Labkeeper archive cannot be downloaded until the file is renamed.',
        manifest_rename: 'Rename',
        manifest_conflict:
            'The project has a file named project.json, and the archive keeps the project description under this name. Rename the file and download the archive again',
    },
    agent_mode: {
        leave: 'Open the full code editor',
        enter: 'Agent mode',
        enter_hint: 'Only the agent and the compiled PDF, no editor',
        no_pdf: 'Describe to the agent the PDF you would like to see',
        document: 'Final document',
    },
    agent_chat: {
        // GH-271: голосовой ввод в поле агента
        voice: {
            start: 'Voice input',
            stop: 'Stop recording and transcribe',
            recognizing: 'Transcribing…',
            price_hint: 'up to ${seconds} s, ${cost} tokens per started 15 s',
            errors: {
                denied: 'No access to the microphone. Allow it in the browser settings',
                no_microphone: 'No microphone found',
                unsupported: 'This browser cannot record audio',
                failed: 'Could not record or transcribe your voice. Please try again',
                too_short: 'The recording is too short',
                nothing_heard: 'No words could be made out in the recording',
                not_recognized:
                    'Could not transcribe the recording. Please try again',
                no_tokens: 'Not enough tokens for speech recognition',
                too_long: 'The recording is too long to transcribe',
                unavailable: 'Speech recognition is unavailable right now',
            },
        },
        tab_label: 'AI agent',
        pdf_tab_label: 'Final document',
        placeholder: 'Enter your promt',
        placeholder_ask: 'Ask about the document, the agent will not change it',
        mode_agent: 'Agent',
        mode_ask: 'Ask',
        mode_agent_hint:
            'Agent mode: the agent edits the document. Click or press Shift+Tab to only ask a question',
        ask_banner:
            'Ask mode: the agent only answers and does not change the project',
        ask_banner_switch: 'Switch to Agent',
        mode_setting: 'Mode',
        mode_setting_hint:
            'In Agent mode the agent edits the document. In Ask mode it only reads and answers, so you can ask without changing anything',
        mode_ask_hint:
            'Ask mode: the agent only reads the document and answers without changing anything. Click or press Shift+Tab to allow edits again',
        resize_prompt: 'Prompt field height',
        send: 'Send',
        abort: 'Stop',
        disclaimer: 'AI may make mistakes. Double-check all generated code.',
        result: 'Result',
        error: 'Error',
        notice: 'Note',
        buy_tokens: 'Proceed to purchase tokens',
        // общая подсказка: под отказом, который вход не снимает, обещать нечего
        guest_login_hint:
            'You are not logged in. With an account the agent has its own token balance and its own history',
        guest_login_hint_limit:
            'You are not logged in, so the agent runs under the limit for unregistered users. Logging in removes that limit: requests are paid from your token balance, and history and changes stay in the document. The iteration count, the context size and the ten minutes per run stay limited after login',
        guest_login_action: 'Login',
        clear_history: 'Clear history',
        clear_history_confirm: 'Are you sure you want to clear the history?',
        clear_history_dont_ask: "Don't ask again",
        history_loading: 'Loading history',
        history_error: 'Could not load the history',
        history_clear_error: 'Could not clear the history. Please try again',
        run_blocked: 'Agent is running',
        context_size: 'Context Size',
        max_iterations: 'Max Iterations',
        context_size_hint:
            'How many tokens the agent may spend on a single model call. A larger context gives a better answer and costs more',
        max_iterations_hint:
            'How many steps the agent takes before it stops. More steps handle harder tasks and cost more',
        guest_limits_hint:
            'Without signing in, the agent gets {iterations} iterations and {tokens} of context per run. After signing in the limits are higher: up to {maxIterations} iterations and {maxTokens} of context, and registration is free',
        compilation: 'Compilation',
        compilation_allowed: 'Allow the agent to compile',
        compilation_allowed_hint:
            'The agent can build the document to check its changes. After a run with a build, the result opens',
        pdf_marks: 'Edits in the PDF',
        pdf_marks_shown: 'Mark agent edits in the PDF',
        pdf_marks_hint_markdown:
            'A green frame over the PDF shows where the agent changed the text. Edits are not marked in a Markdown project: marks are drawn only over the PDF of a LaTeX project',
        pdf_marks_hint:
            'A green frame over the PDF shows where the agent changed the text. Click it to open the edit in the editor',
        settings: 'Agent settings',
        settings_close: 'Close settings',
        editing_locked:
            'The document cannot be edited while the agent is running',
        project_busy:
            'The agent is still working on the project or stopping. The document opens for editing once it is done',
        project_busy_save:
            'The project is busy with the agent. Editing opens once it is done',
        leave_confirm: 'The agent is still running. Leave the page anyway?',
        send_errors: 'Send to agent',
        errors_prompt: 'Fix the compilation errors:',
        errors_prompt_busy:
            'The agent prompt already has text. Send or clear it, then send the errors again',
        errors_agent_running:
            'The agent is still running. Wait for it to finish and send the errors again',
        event: {
            model_call: 'Calling the model',
            compile_started: 'Building the document',
            compile_finished: 'Document built',
            compile_failed: 'Build finished with errors',
            add_segment: 'A new segment has been added №{segment}',
            add_lines_to_segment:
                'Changes have been made to segment №{segment}',
            delete_lines_from_segment: 'Deleted lines from segment №{segment}',
            add_file: 'A new file has been added',
            add_lines_to_file: 'Changes have been made to',
            delete_lines_from_file: 'Deleted lines from',
            replace_text_in_segment: 'Replaced lines in segment №{segment}',
            replace_text_in_file: 'Replaced lines in',
            add_segment_plain: 'Added a segment',
            add_lines_to_segment_plain: 'Changed a segment',
            delete_lines_from_segment_plain: 'Deleted lines from a segment',
            add_file_plain: 'Added a file',
            add_lines_to_file_plain: 'Changed a file',
            delete_lines_from_file_plain: 'Deleted lines from a file',
            replace_text_in_segment_plain: 'Replaced lines in a segment',
            replace_text_in_file_plain: 'Replaced lines in a file',
            delete_segment: 'Deleted segment №{segment}',
            delete_file: 'Deleted file',
            delete_segment_plain: 'Deleted a segment',
            delete_file_plain: 'Deleted a file',
            set_segment_parameters:
                'Changed the parameters of segment №{segment}',
            set_segment_parameters_plain: 'Changed segment parameters',
            set_project_parameters: 'Changed the project parameters',
            set_project_parameters_plain: 'Changed the project parameters',
            list_workspace: 'Reading the document structure',
            read_segment: 'Reading a segment',
            read_segments: 'Reading segments',
            search_segments: 'Searching segments',
            read_file: 'Reading a file',
            read_text_from_image: 'Reading text from an image',
            read_wiki: 'Reading the documentation',
            done: 'Finishing up',
            unknown_tool: 'The agent performed an action',
        },
        change: {
            segment: 'Segment №{segment}',
            file: 'File {file}',
            project: 'Project parameters',
            other: 'A place with no name',
            more: 'and other places in the document',
        },
        stop: {
            ContextOverflow:
                'The task did not fit into the context. Shorten the request or raise the context size',
            IterationLimit:
                'The agent ran out of steps. What it managed to change is already in the document. Try raising the iteration limit or splitting the task',
            Timeout:
                'The server stopped the agent on time, but it managed to write a result. The changes are already in the document',
            // призыв войти приезжает отдельным блоком, в тексте ошибки он был бы вторым
            UnauthorizedLimitExceeded:
                'You have reached the limit for unregistered users',
            PaymentRequired:
                'You have reached the limit on using the assistant.',
            Locked: 'The agent is already running in another tab, or the document is being changed. Wait for it to finish and try again',
            PromptTooLong:
                'The request is too long. Shorten it and send it again',
            QuotaExceeded:
                'The agent was stopped: its next change would exceed a quota. What it managed to change before that is already in the document',
            UnknownError: 'Something went wrong. Please try again',
            ProviderUnavailable:
                'The AI provider is unavailable right now. It is not about your document or your balance: try again in a few minutes',
            compilation_limit:
                'The agent used up its build limit for one run. The changes it made are already in the document. Build the document with Run or ask the agent to continue',
            guest_partial_limit:
                'The agent ran out of the limit for unregistered users: guests get fewer steps, less context and less time per run. The changes it made are already in the document. Signed-in users get much higher limits, and signing up is free',
            guest_compilation_limit:
                'The agent used up the build limit for unregistered users. The changes it made are already in the document. Signed-in users get higher limits, and signing up is free',
            timeout:
                'The agent did not finish within ten minutes. Please try again',
            disconnected:
                'The connection to the agent was lost. Please try again',
            connect_failed:
                'Could not connect to the agent. Check your network and try again',
            save_failed:
                'Could not save the document before the run. The agent would work on an outdated version, so the run was cancelled',
            save_locked:
                'The agent is still finishing the previous request, so the document cannot be saved yet. Try again in a few seconds',
            sync_failed:
                'Could not check the document against the server after the previous run. The run was cancelled so that the agent changes are not overwritten, reload the page and try again',
            aborted:
                'The run was stopped. The agent managed to change these places, and its changes stay in the document:',
            aborted_nothing: 'The run was stopped. The agent changed nothing',
            aborted_guest:
                'The run was stopped. Without an account the agent changes arrive only at the end of a run, so the result is lost entirely and the document stays as it was',
            aborted_unsynced:
                'The run was stopped, but the document could not be re-read, so there is no way to tell what the agent changed. Reload the page',
        },
        context_usage: 'Context {percent}% full',
        context_usage_hint: '{used} of {max} context tokens used',
        checkpoint: {
            region: 'Agent changes',
            accept: 'Accept',
            revert_count: {
                one: 'Revert {n} request',
                few: 'Revert {n} requests',
                many: 'Revert {n} requests',
                other: 'Revert {n} requests',
            },
            revert_plain: 'Revert changes',
            confirm_title: 'Revert the changes?',
            confirm_text:
                'The agent changes in the document will be undone and the highlighted requests removed from the history. This cannot be undone',
            confirm_text_plain:
                'The agent changes in the document will be undone. This cannot be undone',
            confirm_dont_ask: "Don't ask again",
            cancel: 'Cancel',
            history_failed:
                'The changes were undone, but some requests could not be removed from the history. Reload the page',
            history_unavailable:
                'Could not load the history, so nothing was reverted. Please try again',
            changes_count: {
                one: 'Total {n} change',
                few: 'Total {n} changes',
                many: 'Total {n} changes',
                other: 'Total {n} changes',
            },
            settings_title: 'Reverting changes',
            mode_last: 'Last request',
            mode_range: 'Several requests',
            mode_hint:
                'Last request: a new request accepts the previous changes, so only the last one can be reverted. Several requests: changes pile up, and reverting removes every request since there were no changes',
            confirm_setting: 'Ask before reverting',
        },
        steps_toggle: 'Agent steps: {count}',
        files: {
            drop_title: 'Drag or paste a file here',
            drop_hint: 'or click to add it to the document',
            guest_hint: 'Files are available after logging in',
            upload: 'Upload file',
            // GH-244: подпись крестика у файла для экранного диктора
            delete: 'Delete the file {name}',
            mention: 'Add the file {name} that I uploaded to the document',
        },
    },
    mobile_view: {
        files: 'Files',
        editor: 'Editor',
        pdf: 'PDF',
        chat: 'AI agent',
        to_agent: 'Open the AI agent',
    },
    tokens_page: {
        title: 'Top up your token balance',
        subtitle:
            'Tokens power computations, AI generation, and other resource-heavy Labkeeper features.',
        balance_title: 'Your balance',
        balance_caption: 'Tokens available',
        unauth_balance_caption:
            'Log in to view your balance and purchase tokens.',
        buy_title: 'Choose a package',
        buy_subtitle:
            'Purchasing is prepared as a mock flow for now; payment will be connected separately.',
        buy_section_headline_lead: 'One balance',
        buy_section_headline_rest: 'for all your tasks',
        buy_section_intro:
            'Labkeeper uses a transparent token system. Tokens are the platform’s universal currency: you can allocate resources flexibly for whatever your project needs right now — from AI-assisted content generation to heavy server-side computation. You pay only for what you actually use.',
        buy_packages_heading: 'Top-up options:',
        authenticated_buy_balance_prefix: 'Your balance',
        package_quantity_label: 'Token amount',
        package_card_subline_template: '{tokens} for {price}',
        pricing_loading: 'Loading current prices...',
        pricing_error:
            'Could not load current prices. Try refreshing the page.',
        pricing_empty: 'No token packages are available right now.',
        buy_button: 'Buy',
        popular: 'Popular',
        tokens_amount: 'tokens',
        free_benefits: {
            initial_label: 'At registration',
            initial_caption: 'added to a new account right away',
            refill_label: 'Regular top-up',
            refill_caption: 'free every {period}',
        },
        usage_title: 'What tokens are used for',
        usage_items: [
            {
                key: 'agent',
                heading: 'AI assistant (GPT) usage',
                body: 'Ask the model to outline a document, convert text to Markdown, or spot bugs in your code.',
            },
            {
                key: 'compilation',
                heading: 'Server-side compilation',
                body: 'Build heavy PDF documents without freezes. Tokens are charged only while the powerful remote compiler is running.',
            },
            {
                key: 'images',
                heading: 'Image and scan recognition',
                body: 'The agent reads text from pictures and scanned PDFs, such as a photo of your notes or a screenshot of a table, and moves it into the document.',
            },
            {
                key: 'voice',
                heading: 'Voice input',
                body: 'Dictate a request to the agent: your speech turns into text in the request field, and you can edit it before sending.',
            },
        ],
        usage_rates: {
            latex_compilation:
                'LaTeX compilation: {tokens} per 1 second of server time.',
            markdown_compilation:
                'Markdown compilation: {tokens} per 1 second of server time.',
            gpt_text_prompt: 'Text GPT prompt: {tokens} per 1 request.',
            text_recognition: 'Recognition: {tokens} per 1 image or PDF page.',
            speech_recognition:
                'Voice input: {tokens} per every started 15 seconds of recording.',
            speech_max_duration: 'One recording lasts up to {seconds} seconds.',
        },
        modal: {
            title: 'Token purchase',
            gateway_notice:
                'Payment is processed via the secure YuKassa payment gateway',
            consent_offer_prefix:
                'By clicking the “Proceed to payment” button, you accept the ',
            consent_offer_link: 'Public Offer',
            consent_privacy_prefix:
                'By clicking “Proceed to payment”, you consent to ',
            consent_privacy_link: 'the processing of personal data',
            consent_privacy_policy_prefix:
                'By clicking “Proceed to payment”, you agree to the ',
            consent_privacy_policy_link: 'Privacy Policy',
            pay_button: 'Proceed to payment',
            payment_loading: 'Creating payment...',
            payment_error: 'Could not create payment. Please try again later.',
            widget_error:
                'Could not open the payment form. Please try again later.',
        },
        navigation: {
            templates: 'Templates',
            tokens: 'Tokens',
            blog: 'Knowledge Base',
            advantages: 'Advantages',
            features: 'Features',
            about: 'About Us',
            login: 'Login',
            logout: 'Log out',
            editor: 'Editor',
            projects: 'My projects',
        },
        footer: {
            copyright: `© 2024—${new Date().getFullYear()}`,
            wiki_nav: 'Documentation',
            nav_aria: 'Marketing site navigation',
            contact_label: 'Contact',
        },
    },
    compile_error: {
        [CompileError.CODE_NO_END_QUOTES]: 'No closing quotes',
        [CompileError.UNKNOWN_SYMBOL]: 'Unknown symbol',
        [CompileError.QUOTA_EXCEEDED]: 'Quota exceeded',
        [CompileError.OPERATOR_EXPECTED]: 'Operator expected',
        [CompileError.NUMBER_EXPECTED]: 'Number expected',
        [CompileError.NAME_EXPECTED]: 'Variable name expected',
        [CompileError.NO_SUCH_VARIABLE]: 'No such variable',
        [CompileError.STRING_ARGUMENT_EXPECTED]: 'String argument expected',
        [CompileError.ARRAY_ARGUMENT_EXPECTED]: 'Array argument expected',
        [CompileError.NO_SUCH_FUNCTION]: 'No such function',
        [CompileError.ARITHMETIC_ERROR]: 'Division by zero error',
        [CompileError.CANCELED]: 'Computation canceled',
        [CompileError.NOT_ENOUGH_WORKERS]:
            'Not enough computational power on servers to compile',
        [CompileError.INCORRECT_ARGUMENTS_COUNT]:
            'Incorrect number of arguments in the function ',
        [CompileError.VARIABLE_INSERT_ERROR]:
            'Error inserting variable into md text',
        [CompileError.FILE_USAGE_NOT_ALLOWED]: 'Sign in to use files and plots',
        [CompileError.TOO_MUCH_FILES]: 'Too much files for one project',
        [CompileError.INCORRECT_ARGUMENT_SIZE]:
            'Incorrect array argument length in function',
        [CompileError.INCORRECT_ARGUMENT]:
            'Incorrect argument size in function',
        [CompileError.FUNCTION_HAS_NO_RETURN_VALUE]:
            'No return value in function',
        [CompileError.MULTIPLE_ERROR]: 'Multiple error',
        [CompileError.LOGIN_REQUIRED]:
            'Builds without signing in are used up for today. Sign in to build the document',
        [CompileError.NAME_RESERVED]:
            'E and PI can not be used as variable name',
        [CompileError.INCORRECT_INFL_DEFINITION_ARRAY_SIZE]:
            'The error cannot be set as an array',
        [CompileError.INCORRECT_INFL_DEFINITION_VALUE_WITH_INFL]:
            'The error should not be set to a value that already has an error',
        [CompileError.ARRAY_HAVE_ONLY_ZERO_VALUES]:
            'Array may not contain only zero values. Check array error and round mode.',
        [CompileError.LATEX_ERROR]: 'Latex error',
        [CompileError.MAIN_FILE_NOT_FOUND]:
            'The main file {file} is not found. Choose another entry point in the project settings',
    },
    error_common: {
        segment: 'Segment',
        file: 'File',
        common_errors: 'General errors',
        line: 'line',
        operator_expected: 'Operator expected',
        now: 'Now',
        max: 'Max',
        new_line: 'New line',
        variable: 'Variable',
        // GH-397: ошибки в служебных файлах сборки, которых нет в проекте
        aux_files: {
            toc: 'Table of contents: check the section headings',
            lof: 'List of figures: check the captions',
            lot: 'List of tables: check the captions',
            bbl: 'Bibliography: check the .bib file',
            aux: 'Build file: check the headings and \\label',
        },
    },
    authorization: {
        login_reasons: {
            files: 'A document with files builds after you sign in. Signing in is free',
            compile_limit:
                'Builds without signing in are used up for today. The document builds after you sign in',
            clone: 'The copy is saved to your account. Signing in is free',
            file_manager:
                'Files are stored in your account. Signing in is free',
        },
        title: 'Authorization',
        loginVia: 'Login via',
        loginAndPasswoord: 'Login and password',
        login: 'Login',
        loginInput: 'Login',
        password: 'Password',
        registration: 'Registration',
        forgotPassword: 'Forgot password?',
        sendCode: 'Send code',
        confirmCode: 'Confirm code',
        resendCode: 'Resend code',
        save: 'Save',
        confirmPassword: 'Confirm password',
        alreadyHaveAccount: 'Already have an account?',
        createAccount: 'Create account',
        continue: 'Continue',
        closeConfirmation: {
            title: 'Interrupt the process?',
            description:
                'The entered data will be lost, and registration or password recovery will be interrupted.',
            interrupt: 'Interrupt',
            continue: 'Continue',
        },
        personalDataAgreement:
            'I consent to the processing of my personal data in accordance with',
        personalDataPolicyLink: 'the Personal Data Processing Policy',
        personalDataAgreementAnd: 'and',
        personalDataConsentLink: 'the Personal Data Processing Consent',
        // GH-253: капча не загрузилась или её проверка устарела
        captcha: {
            loadFailed:
                'The captcha did not load. Turn off your ad blocker or VPN and try again',
            reloadCaptcha: 'Reload the captcha',
            reloadPage: 'Reload the page',
            expired: 'The captcha check has expired, please pass it again',
        },
        views: {
            email: 'Enter your email',
            code: 'Enter the code',
            password: 'Set password',
            success: 'Success',
            emailSubtitle: 'We will send a verification code to your email',
            codeSubtitle: 'Enter the code we sent to your email',
            passwordSubtitle: 'Create a strong password for your account',
            successSubtitle: 'Your password has been successfully changed',
        },
        errors: {
            userExists: 'User with this email already exists',
            userNotFound: 'User not found',
            invalidEmail: 'Invalid email format',
            captchaError: 'Captcha check failed, please try again',
            invalidCode: 'Invalid code',
            invalidPassword: 'Password must contain at least 8 characters',
            passwordsDontMatch: 'Passwords do not match',
            fillAllFields: 'Please fill in all fields',
            passwordSetError: 'Error setting password',
            credentialsError: 'Incorrect login or password',
            oauthError: 'Error while authenticating via third party provider',
            oauthNoEmail:
                'Your Yandex ID has no email. Add one in Yandex ID settings or sign in with email and password',
            unknownError: 'Unknown error',
            // GH-302: nginx отвечает 429, когда входов или писем с адреса слишком много
            tooManyRequests: 'Too many attempts, try again in a minute',
        },
    },
    loginModal: {
        submit: 'Login',
        loginToProceed: 'Login to proceed',
        description: 'You were logout, because your session expired',
    },
    quota_definition: {
        '1': 'Too many segments',
        '2': 'Too many exponential operators',
        '3': 'Too many characters',
        '4': 'Too many functions',
        '5': 'Constants are too large',
        '6': 'Program execution time exceeded',
    },
    // GH-394: загрузка файла с занятым именем
    upload_conflict: {
        title: 'The file {file} already exists',
        question:
            'Replace it with the new one or save the new one next to it as {copy}?',
        held: 'An agent change you have not accepted yet holds this file, so it cannot be replaced: accept or reject the change first. The new file can be saved next to it as {copy}.',
        replace: 'Replace',
        replace_all: 'Replace all ({count})',
        copy: 'Save a copy',
        cancel: 'Cancel',
    },

    filemanager: {
        title: 'Files',
        add: 'Add files',
        dropzoneTitle: 'Drop files here',
        root_folder: 'Your files',
        drop_to_root: 'Drop files to your files',
        drop_to_folder: 'Drop files to ${path}',
        upload_target: 'Upload to: ${path}',
        delete: 'Delete',
        edit: 'Edit',
        your_files: 'Your files',
        system_files: 'System files',
        create_folder: 'New folder',
        create_file: 'Create file',
        empty: 'No files yet',
        errors: {
            tooMuchFiles: 'Too much files for one project',
            tooBigFile: 'The file is too large',
            sessionExpired: 'Session has expired',
            notEnoughRights: "You don't have enough rights to view the project",
            internalError: 'Internal error.\nWe are working on it!',
            notSupported: 'Media type is not supported',
            zipArchive:
                "This is an archive and can't be added to a project. Create a project from it instead: My projects → New project → Project from an archive",
            notFound: 'Project not found',
            noNetwork:
                'No connection to the server. Check your internet connection and try again',
            bad_name: 'Name contains invalid characters or is too long',
            fileAlreadyExists: 'A file with this name already exists',
            rename_file_failed: 'Could not rename file. Please try again',
            rename_folder_failed: 'Could not rename folder. Please try again',
            folder_locked:
                'The folder is busy with another operation. Please try again shortly',
            delete_file_failed: 'Could not delete the file. Please try again',
            upload_failed: 'Could not upload file. Please try again',
            unreadable:
                'The browser could not read the file. Copy it to another folder and choose it again, or open the site in another browser',
            project_busy:
                'The file {file} is not uploaded: the project is busy with a build or another operation. Try again in a minute',
            closed_project: 'The project is private. If it is yours, sign in',
            file_not_saved:
                'Could not save the file. Check the connection and try again',
        },
    },
    share_modal: {
        title: 'Share to',
        private_access: 'Access is only for me',
        public_access: 'Access for everyone',
        copy_link: 'Copy the link for sharing',
        link_copied: 'Link copied to clipboard',
        copy_error: 'Failed to copy link',
    },
    delete_files_modal: {
        title: 'You removed all file links from your code. Do you want to delete the following files from the project?',
        agent_title: 'Delete the file from the project?',
        agent_file_used:
            'The file is used in the project code. Once it is deleted, the links to it will stop working.',
        agent_file_unused:
            'The file will be deleted from the project, not just from the list above the prompt.',
        agent_irreversible: 'This cannot be undone.',
        delete: 'Delete',
        cancel: 'Cancel',
    },
    privacy_policy_acceptance_modal: {
        title: 'Privacy Policy',
        description_prefix:
            'To continue using the Labkeeper website, please read ',
        privacy_policy: 'the Privacy Policy',
        description_middle: ' and accept ',
        personal_data_consent: 'the Personal Data Processing Consent',
        description_suffix: '.',
        accept: 'Accept',
        error: 'Failed to save privacy policy acceptance. Please try again',
    },
    cross_border_consent_modal: {
        title: 'Data transfer to DeepSeek',
        consent_prefix: 'I consent to the ',
        consent_link: 'cross-border transfer',
        consent_suffix:
            ' of the data I enter to the DeepSeek service for processing my request and generating a response',
        accept: 'Continue',
        cancel: 'Cancel',
    },
    wiki: 'wiki',
    readonly_public_project: 'readonly public project',
    clone: 'Clone',
    edit_copy: 'Edit a copy',
    quota_modal: {
        title: 'Quota exceeded',
        operations: {
            save_program:
                'The document is not saved: it exceeds a quota. The PDF cannot be built until the document is saved.',
            save_file: 'The file is not saved in the project.',
            create_project: 'The project is not created.',
            clone_project: 'The copy of the project is not created.',
            import_project: 'The project from the archive is not created.',
            revert_change:
                'The agent change is not reverted: the document would exceed a quota.',
            agent: 'The agent stopped: its next change would exceed a quota. What it did before that is saved.',
        },
        line: '{label}: {value} of {limit}',
        line_no_value: '{label}: at most {limit}',
        line_no_limit: '{label}: {value}',
        kinds: {
            Segments: 'Segments in the document',
            Symbols: 'Characters in the document',
            ExponentOperation: 'Power in a computation',
            Tokens: 'Tokens in a computation',
            PrimitiveFunctions: 'Function calls in a computation',
            MaximumConstant: 'Number in a computation',
            TimeLimit: 'Run time, s',
            MemoryLimit: 'Memory of a run',
            GeneratedFiles: 'Files in one run',
            FileSize: 'File size',
            FilesCount: 'Files in the project',
            UnpackedArchive: 'Unpacked archive',
            Projects: 'Projects',
        },
        unknown_kind: 'Quota {kind}',
        no_details: 'The server did not say which quota is exceeded.',
        support:
            'The quota can be raised: write to us, and we will increase it.',
        contact: 'Contact support',
        close: 'Got it',
        reopen: 'Not saved: quota exceeded. Click for details',
        bytes: { b: 'B', kb: 'KB', mb: 'MB', gb: 'GB' },
        draft_subject: 'Raise my quota',
        draft_intro: 'Hello! Please raise my quota.',
        draft_project: 'Project: {project}',
    },
    contact_modal: {
        button: 'Contact us',
        title: 'Contact us',
        subject: 'Subject',
        subject_placeholder: 'Briefly describe the subject',
        message: 'Message',
        message_placeholder: 'Describe your question or suggestion',
        send: 'Send',
        cancel: 'Cancel',
        warn: 'Please fill in subject and message',
        err: 'Failed to open mail client',
        contact_email: 'Contact email',
        contact_form: 'Contact form',
        agreement_prefix: 'By contacting us, you acknowledge',
        privacy_policy: 'the Privacy Policy',
        agreement_and: 'and',
        personal_data_consent: 'the Personal Data Processing Consent',
    },

    prompt_modal: {
        errors: {
            payment_required: 'You need to top up your token balance.',
        },
    },

    hunks: {
        accept: 'Accept change',
        revert: 'Revert change',
        accept_add: 'Accept and add',
        accept_all: 'Accept all',
        revert_all: 'Revert all',
        total_changes: 'Total {n} changes',
        new: 'new',
        deleted: 'deleted',
        collapse_bar: 'Collapse changes bar',
        expand_bar: 'Expand changes bar',
        parameters_changed: 'The agent changed parameters:',
        project_parameters_changed: 'The agent changed the project parameters:',
        project_parameters_badge: 'The agent changed the project parameters',
        parameter_yes: 'yes',
        parameter_no: 'no',
        errors: {
            accept_failed: 'Some changes could not be accepted, try again',
            revert_failed: 'Some changes could not be reverted, try again',
        },
    },

    // GH-398: старт без данных пользователя и страница ошибки
    startup_failure: {
        network:
            'No connection to the server. Check your internet and press Retry.',
        error: 'The editor could not load. Press Retry. If it does not help, open the site in a window without browser extensions: their scripts sometimes break the page.',
        retry: 'Retry',
    },

    error_page: {
        title: 'Something went wrong',
        description:
            'The error has been reported. Reload the page: it usually helps.',
        extensions:
            'If the error repeats, open the site in a private window or turn off browser extensions: their scripts sometimes break the page.',
        reload: 'Reload the page',
        home: 'Go to home',
    },

    contact_ok: 'We have received your feedback',
    contact_error: 'An unexpected error has occurred',
};
