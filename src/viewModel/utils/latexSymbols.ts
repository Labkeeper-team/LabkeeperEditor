import type { Language } from '../dictionaries';

/**
 * GH-450: палитра символов LaTeX и шаблонов формул. Названия нужны поиску:
 * человек знает «альфа» или «интеграл», а команду нет
 */
export const SYMBOL_GROUPS = [
    'templates',
    'greek',
    'operators',
    'relations',
    'arrows',
    'other',
] as const;

export type SymbolGroup = (typeof SYMBOL_GROUPS)[number];

export interface LatexSymbol {
    /** Команда, она же ключ в недавних */
    id: string;
    group: SymbolGroup;
    /** Что показать в клетке. У шаблонов со степенями: x^{n} */
    preview: string;
    /** Код символа, а у шаблона разметка с местами ${1}, ${2:n} по порядку обхода */
    code: string;
    names: Record<Language, string[]>;
}

/** preview, код, названия «русские|английские|китайские», синонимы через запятую */
type Row = [preview: string, code: string, names: string];

/**
 * Первое место это то, над чем действие: выражение под знаком суммы, а не её
 * предел. Туда попадает выделенный текст
 */
const TEMPLATES: Row[] = [
    ['a/b', '\\frac{${1}}{${2}}', 'Дробь|Fraction|分数'],
    ['√x', '\\sqrt{${1}}', 'Корень,квадратный корень|Square root|平方根'],
    ['^{n}√x', '\\sqrt[${2:n}]{${1}}', 'Корень степени n|Nth root|n 次方根'],
    ['x^{n}', '${1}^{${2}}', 'Степень|Power,exponent,superscript|上标,幂'],
    ['x_{n}', '${1}_{${2}}', 'Нижний индекс|Index,subscript|下标'],
    [
        'x_{n}^{m}',
        '${1}_{${2}}^{${3}}',
        'Индекс и степень|Index and power|上下标',
    ],
    ['∑_{n}^{m}', '\\sum_{${2:i=1}}^{${3:n}} ${1}', 'Сумма|Sum|求和'],
    [
        '∏_{n}^{m}',
        '\\prod_{${2:i=1}}^{${3:n}} ${1}',
        'Произведение|Product|连乘',
    ],
    [
        '∫_{a}^{b}',
        '\\int_{${2:a}}^{${3:b}} ${1} \\, d${4:x}',
        'Определённый интеграл|Definite integral|定积分',
    ],
    ['∫ dx', '\\int ${1} \\, d${2:x}', 'Интеграл|Integral|积分'],
    ['lim', '\\lim_{${2:x \\to 0}} ${1}', 'Предел|Limit|极限'],
    ['dy/dx', '\\frac{d${1:y}}{d${2:x}}', 'Производная|Derivative|导数'],
    [
        '∂y/∂x',
        '\\frac{\\partial ${1:y}}{\\partial ${2:x}}',
        'Частная производная|Partial derivative|偏导数',
    ],
    ['x⃗', '\\vec{${1}}', 'Вектор|Vector|向量'],
    [
        'x̅',
        '\\overline{${1}}',
        'Черта сверху,среднее|Overline,mean|上划线,平均值',
    ],
    [
        '( x )',
        '\\left( ${1} \\right)',
        'Скобки по высоте|Tall brackets,parentheses|自适应括号',
    ],
    ['| x |', '\\left| ${1} \\right|', 'Модуль|Absolute value,modulus|绝对值'],
    [
        '(⋮⋮)',
        '\\begin{pmatrix} ${1} & ${2} \\\\ ${3} & ${4} \\end{pmatrix}',
        'Матрица|Matrix|矩阵',
    ],
    [
        '{ ⋮',
        '\\begin{cases} ${1} \\\\ ${2} \\end{cases}',
        'Система|System,cases|方程组',
    ],
    ['abc', '\\text{${1}}', 'Текст в формуле|Text in a formula|公式中的文字'],
];

const GREEK: Row[] = [
    ['α', '\\alpha', 'альфа||阿尔法'],
    ['β', '\\beta', 'бета||贝塔'],
    ['γ', '\\gamma', 'гамма||伽马'],
    ['δ', '\\delta', 'дельта||德尔塔'],
    ['ε', '\\varepsilon', 'эпсилон|epsilon|艾普西龙'],
    ['ϵ', '\\epsilon', 'эпсилон||艾普西龙'],
    ['ζ', '\\zeta', 'дзета,зета||泽塔'],
    ['η', '\\eta', 'эта||伊塔'],
    ['θ', '\\theta', 'тета||西塔'],
    ['ϑ', '\\vartheta', 'тета|theta|西塔'],
    ['ι', '\\iota', 'йота||约塔'],
    ['κ', '\\kappa', 'каппа||卡帕'],
    ['λ', '\\lambda', 'лямбда,ламбда||拉姆达'],
    ['μ', '\\mu', 'мю|micro|缪'],
    ['ν', '\\nu', 'ню||纽'],
    ['ξ', '\\xi', 'кси||克西'],
    ['π', '\\pi', 'пи||派'],
    ['ρ', '\\rho', 'ро||柔'],
    ['σ', '\\sigma', 'сигма||西格玛'],
    ['τ', '\\tau', 'тау||陶'],
    ['υ', '\\upsilon', 'ипсилон||宇普西龙'],
    ['φ', '\\varphi', 'фи|phi|斐'],
    ['ϕ', '\\phi', 'фи||斐'],
    ['χ', '\\chi', 'хи||希'],
    ['ψ', '\\psi', 'пси||普西'],
    ['ω', '\\omega', 'омега||欧米伽'],
    ['Γ', '\\Gamma', 'гамма заглавная|capital gamma|大写伽马'],
    ['Δ', '\\Delta', 'дельта заглавная,приращение|capital delta|大写德尔塔'],
    ['Θ', '\\Theta', 'тета заглавная|capital theta|大写西塔'],
    ['Λ', '\\Lambda', 'лямбда заглавная|capital lambda|大写拉姆达'],
    ['Ξ', '\\Xi', 'кси заглавная|capital xi|大写克西'],
    ['Π', '\\Pi', 'пи заглавная|capital pi|大写派'],
    ['Σ', '\\Sigma', 'сигма заглавная|capital sigma|大写西格玛'],
    ['Υ', '\\Upsilon', 'ипсилон заглавная|capital upsilon|大写宇普西龙'],
    ['Φ', '\\Phi', 'фи заглавная|capital phi|大写斐'],
    ['Ψ', '\\Psi', 'пси заглавная|capital psi|大写普西'],
    ['Ω', '\\Omega', 'омега заглавная,ом|capital omega,ohm|大写欧米伽,欧姆'],
];

const OPERATORS: Row[] = [
    ['±', '\\pm', 'плюс-минус|plus minus|正负'],
    ['∓', '\\mp', 'минус-плюс|minus plus|负正'],
    ['×', '\\times', 'умножить,крест|multiply|乘'],
    ['·', '\\cdot', 'точка,умножить|dot,multiply|点乘'],
    ['÷', '\\div', 'разделить,деление|divide|除'],
    ['∗', '\\ast', 'звёздочка,свёртка|asterisk|星号'],
    ['∘', '\\circ', 'кружок,композиция|circle,composition|复合'],
    ['⊕', '\\oplus', 'прямая сумма,плюс в круге|direct sum|直和'],
    ['⊖', '\\ominus', 'минус в круге|circled minus|圈减'],
    ['⊗', '\\otimes', 'тензорное произведение|tensor product|张量积'],
    ['⊙', '\\odot', 'точка в круге|circled dot|圈点'],
    ['∑', '\\sum', 'сумма|sum|求和'],
    ['∏', '\\prod', 'произведение|product|连乘'],
    ['∫', '\\int', 'интеграл|integral|积分'],
    ['∬', '\\iint', 'двойной интеграл|double integral|二重积分'],
    ['∭', '\\iiint', 'тройной интеграл|triple integral|三重积分'],
    ['∮', '\\oint', 'контурный интеграл|contour integral|环路积分'],
    ['∂', '\\partial', 'частная производная,дэ|partial derivative|偏导'],
    ['∇', '\\nabla', 'набла,градиент|gradient|梯度'],
    ['∩', '\\cap', 'пересечение|intersection|交集'],
    ['∪', '\\cup', 'объединение|union|并集'],
    ['∖', '\\setminus', 'разность множеств|set difference|差集'],
    ['∧', '\\wedge', 'и,конъюнкция|and|与'],
    ['∨', '\\vee', 'или,дизъюнкция|or|或'],
    ['¬', '\\neg', 'не,отрицание|not|非'],
    ['sin', '\\sin', 'синус|sine|正弦'],
    ['cos', '\\cos', 'косинус|cosine|余弦'],
    ['tan', '\\tan', 'тангенс|tangent|正切'],
    ['ln', '\\ln', 'натуральный логарифм|natural logarithm|自然对数'],
    ['log', '\\log', 'логарифм|logarithm|对数'],
    ['exp', '\\exp', 'экспонента|exponential|指数'],
    ['max', '\\max', 'максимум|maximum|最大'],
    ['min', '\\min', 'минимум|minimum|最小'],
];

const RELATIONS: Row[] = [
    ['≤', '\\leq', 'меньше или равно|less or equal|小于等于'],
    ['≥', '\\geq', 'больше или равно|greater or equal|大于等于'],
    ['⩽', '\\leqslant', 'меньше или равно|less or equal|小于等于'],
    ['⩾', '\\geqslant', 'больше или равно|greater or equal|大于等于'],
    ['≪', '\\ll', 'много меньше|much less|远小于'],
    ['≫', '\\gg', 'много больше|much greater|远大于'],
    ['≠', '\\neq', 'не равно|not equal|不等于'],
    ['≈', '\\approx', 'приблизительно|approximately|约等于'],
    ['≡', '\\equiv', 'тождественно,сравнимо|identical,congruent|恒等于'],
    ['∼', '\\sim', 'подобно,тильда|similar,tilde|相似'],
    ['≃', '\\simeq', 'асимптотически равно|asymptotically equal|渐近等于'],
    ['≅', '\\cong', 'конгруэнтно,изоморфно|isomorphic|全等'],
    ['∝', '\\propto', 'пропорционально|proportional|正比于'],
    ['∈', '\\in', 'принадлежит|element of|属于'],
    ['∉', '\\notin', 'не принадлежит|not element of|不属于'],
    ['∋', '\\ni', 'содержит|contains|包含元素'],
    ['⊂', '\\subset', 'подмножество|subset|子集'],
    ['⊆', '\\subseteq', 'подмножество или равно|subset or equal|子集或等于'],
    ['⊃', '\\supset', 'надмножество|superset|超集'],
    ['⊇', '\\supseteq', 'надмножество или равно|superset or equal|超集或等于'],
    ['⊥', '\\perp', 'перпендикулярно|perpendicular|垂直'],
    ['∥', '\\parallel', 'параллельно|parallel|平行'],
    ['∣', '\\mid', 'делит,при условии|divides,given|整除'],
];

const ARROWS: Row[] = [
    ['→', '\\to', 'стрелка вправо,стремится|right arrow,tends to|右箭头'],
    ['←', '\\leftarrow', 'стрелка влево|left arrow|左箭头'],
    ['↔', '\\leftrightarrow', 'стрелка в обе стороны|both ways|双向箭头'],
    ['⇒', '\\Rightarrow', 'следует|implies|推出'],
    ['⇐', '\\Leftarrow', 'следует из|follows from|由此得'],
    ['⇔', '\\Leftrightarrow', 'равносильно,эквивалентно|equivalent,iff|等价'],
    [
        '⟶',
        '\\longrightarrow',
        'длинная стрелка вправо|long right arrow|长右箭头',
    ],
    ['⟵', '\\longleftarrow', 'длинная стрелка влево|long left arrow|长左箭头'],
    ['↦', '\\mapsto', 'отображается в|maps to|映射到'],
    ['⇌', '\\rightleftharpoons', 'обратимая реакция|equilibrium|可逆反应'],
    ['↑', '\\uparrow', 'стрелка вверх|up arrow|上箭头'],
    ['↓', '\\downarrow', 'стрелка вниз|down arrow|下箭头'],
    ['↗', '\\nearrow', 'стрелка вверх вправо|up right arrow|右上箭头'],
    ['↘', '\\searrow', 'стрелка вниз вправо|down right arrow|右下箭头'],
    ['↪', '\\hookrightarrow', 'вложение|embedding|嵌入'],
];

const OTHER: Row[] = [
    ['∞', '\\infty', 'бесконечность|infinity|无穷'],
    ['∀', '\\forall', 'для всех,любой|for all|任意'],
    ['∃', '\\exists', 'существует|exists|存在'],
    ['∄', '\\nexists', 'не существует|does not exist|不存在'],
    ['∅', '\\varnothing', 'пустое множество|empty set|空集'],
    ['ℝ', '\\mathbb{R}', 'действительные числа|real numbers|实数'],
    ['ℕ', '\\mathbb{N}', 'натуральные числа|natural numbers|自然数'],
    ['ℤ', '\\mathbb{Z}', 'целые числа|integers|整数'],
    ['ℚ', '\\mathbb{Q}', 'рациональные числа|rational numbers|有理数'],
    ['ℂ', '\\mathbb{C}', 'комплексные числа|complex numbers|复数'],
    [
        'ℏ',
        '\\hbar',
        'постоянная планка,аш с чертой|planck constant|约化普朗克常数',
    ],
    ['ℓ', '\\ell', 'эль|script l|花体l'],
    ['ℜ', '\\Re', 'действительная часть|real part|实部'],
    ['ℑ', '\\Im', 'мнимая часть|imaginary part|虚部'],
    ['∠', '\\angle', 'угол|angle|角'],
    ['°', '^{\\circ}', 'градус|degree|度'],
    ['′', "'", 'штрих|prime|撇'],
    ['△', '\\triangle', 'треугольник|triangle|三角形'],
    ['∴', '\\therefore', 'следовательно|therefore|所以'],
    ['…', '\\ldots', 'многоточие|dots,ellipsis|省略号'],
    ['⋯', '\\cdots', 'многоточие по центру|centered dots|居中省略号'],
    ['⋮', '\\vdots', 'многоточие вертикальное|vertical dots|竖省略号'],
    ['⋱', '\\ddots', 'многоточие по диагонали|diagonal dots|斜省略号'],
    ['⟨', '\\langle', 'угловая скобка|angle bracket|左尖括号'],
    ['⟩', '\\rangle', 'угловая скобка|angle bracket|右尖括号'],
    ['⌊', '\\lfloor', 'округление вниз,пол|floor|向下取整'],
    ['⌋', '\\rfloor', 'округление вниз,пол|floor|向下取整'],
    ['⌈', '\\lceil', 'округление вверх,потолок|ceiling|向上取整'],
    ['⌉', '\\rceil', 'округление вверх,потолок|ceiling|向上取整'],
    ['‖', '\\|', 'норма|norm|范数'],
];

const symbolsOf = (group: SymbolGroup, rows: Row[]): LatexSymbol[] =>
    rows.map(([preview, code, names]) => {
        const [ru, en, zh] = names
            .split('|')
            .map((list) => list.split(',').filter(Boolean));
        const command = code.replace(/^\\/, '');
        return {
            id: code,
            group,
            preview,
            code,
            names: { ru, en: en.length ? en : [command], zh },
        };
    });

export const LATEX_SYMBOLS: LatexSymbol[] = [
    ...symbolsOf('templates', TEMPLATES),
    ...symbolsOf('greek', GREEK),
    ...symbolsOf('operators', OPERATORS),
    ...symbolsOf('relations', RELATIONS),
    ...symbolsOf('arrows', ARROWS),
    ...symbolsOf('other', OTHER),
];

const BY_ID = new Map(LATEX_SYMBOLS.map((symbol) => [symbol.id, symbol]));

export const latexSymbolById = (id: string): LatexSymbol | undefined =>
    BY_ID.get(id);

const normalized = (text: string) => text.toLowerCase().replace(/ё/g, 'е');

/** Насколько символ подходит запросу: 0 точнее всего, null не подходит */
function rankOf(symbol: LatexSymbol, query: string): number | null {
    // регистр различает \Omega и \omega, но искать можно и без него
    if (symbol.preview === query || symbol.code === `\\${query}`) {
        return 0;
    }
    const command = /^\\?([A-Za-z]+)/.exec(symbol.code)?.[1] ?? '';
    const words = [command, ...Object.values(symbol.names).flat()].map(
        normalized
    );
    const wanted = normalized(query);
    if (words.includes(wanted)) {
        return 1;
    }
    if (words.some((word) => word.startsWith(wanted))) {
        return 2;
    }
    return words.some((word) => word.includes(wanted)) ? 3 : null;
}

/**
 * Поиск по команде (leq или \leq), самому знаку (α) и названию на любом из
 * языков. Первым идёт самый точный: его вставляет Enter
 */
export function searchLatexSymbols(input: string): LatexSymbol[] {
    const query = input.trim().replace(/^\\/, '');
    if (!query) {
        return [];
    }
    return LATEX_SYMBOLS.map((symbol) => ({
        symbol,
        rank: rankOf(symbol, query),
    }))
        .filter(({ rank }) => rank !== null)
        .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
        .map(({ symbol }) => symbol);
}

/** Сколько недавних помещается в одну строку палитры */
export const RECENT_SYMBOLS_LIMIT = 9;

/** Недавние: последний вставленный первым, без повторов */
export const withRecentSymbol = (recent: string[], id: string): string[] =>
    [id, ...recent.filter((other) => other !== id)].slice(
        0,
        RECENT_SYMBOLS_LIMIT
    );
