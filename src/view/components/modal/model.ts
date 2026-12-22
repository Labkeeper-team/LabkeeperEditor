import React from 'react';

export interface ModalProps {
    showModal: boolean;
    children: React.ReactNode;
    onClose: () => void;
    focusKey?: unknown;
    closeable?: boolean;
    /** Свой класс белого окна: ширину задаёт окно, а не только его содержимое */
    containerClassName?: string;
}
