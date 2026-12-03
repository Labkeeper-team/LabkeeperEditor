import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { useDispatch, useSelector } from 'react-redux';
import classNames from 'classnames';
import { useIsProjectReadonly } from '../../../../../../store/selectors/program';

import { useDictionary } from '../../../../../../store/selectors/translations';

import {
    DIAGRAM_SEGMENT_TYPES,
    SegmentType,
} from '../../../../../../../model/domain.ts';
import { controller } from '../../../../../../../main.tsx';
import { AppDispatch } from '../../../../../../store';
import { EditorTypeDivider, SegmentDividerProps } from './model.ts';

import { useHoverIntentClose } from '../../../../../../hooks/useHoverIntentClose';

import './style.scss';

export const SegmentDivider: React.FC<SegmentDividerProps> = ({
    showDivider,
    index,
}) => {
    const dispatch = useDispatch<AppDispatch>();

    const projectIsReadonly = useSelector(useIsProjectReadonly);

    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const { scheduleClose, cancelClose } = useHoverIntentClose(() =>
        setIsOpen(false)
    );
    const dictionary = useSelector(useDictionary);

    useEffect(() => {
        if (!isOpen) {
            return;
        }

        const onDocumentClick = (event: MouseEvent) => {
            const target = event.target;
            if (
                !(target instanceof Node) ||
                containerRef.current?.contains(target)
            ) {
                return;
            }
            setIsOpen(false);
        };

        document.addEventListener('click', onDocumentClick);
        return () => {
            document.removeEventListener('click', onDocumentClick);
        };
    }, [isOpen]);

    const onAdd = useCallback(
        (type: SegmentType) => {
            dispatch(
                controller.onSegmentAddedViaDividerRequest({
                    after: index,
                    segmentType: type,
                })
            );
        },
        [index, dispatch]
    );

    const createOnClick = useCallback(
        (type: SegmentType) => {
            return () => {
                onAdd(type);
                setIsOpen(false);
            };
        },
        [onAdd]
    );

    const editorTypes: EditorTypeDivider[] = useMemo(
        () => [
            {
                type: 'md',
                text: dictionary.segment_divider.markdown,
            },
            {
                type: 'latex',
                text: dictionary.segment_divider.latex,
            },
            {
                type: 'asciimath',
                text: dictionary.segment_divider.asciimath,
            },
            {
                type: 'computational',
                text: dictionary.segment_divider.computation,
            },
            ...DIAGRAM_SEGMENT_TYPES.map((type) => ({
                type,
                text: dictionary.segment_divider[type],
            })),
        ],
        [dictionary]
    );
    if (!showDivider) {
        return null;
    }
    return (
        <div className="segment-divider">
            <div className="divider-line" />
            <div
                ref={containerRef}
                className="divider-button-container"
                // GH-303: курсор вернулся к кнопке или в список, и закрытие отменяется
                onMouseEnter={cancelClose}
            >
                <button
                    className={classNames('divider-button', { active: isOpen })}
                    disabled={projectIsReadonly}
                    onClick={() => {
                        if (projectIsReadonly) return;
                        cancelClose();
                        setIsOpen(!isOpen);
                    }}
                >
                    {dictionary.segment_divider.add}
                </button>
                {isOpen && !projectIsReadonly && (
                    <div
                        className="divider-dropdown"
                        onMouseLeave={scheduleClose}
                        onMouseEnter={cancelClose}
                    >
                        {editorTypes.map(({ type, text }) => {
                            return (
                                <button
                                    key={type}
                                    onClick={createOnClick(type)}
                                >
                                    {text}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
            <div className="divider-line" />
        </div>
    );
};
