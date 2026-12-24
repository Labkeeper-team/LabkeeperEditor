import type { SVGProps } from 'react';

/** GH-401: из этого файла собирается PDF: лист, из которого выходит стрелка */
export const MainFileIcon = (props: SVGProps<SVGSVGElement>) => (
    <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...props}
    >
        <path d="M9 13.25H3.75a1 1 0 0 1-1-1v-8.5a1 1 0 0 1 1-1h4.5l3 3V7" />
        <path d="M7 10h6.5M11 7.5l2.5 2.5-2.5 2.5" />
    </svg>
);
