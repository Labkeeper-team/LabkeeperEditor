import { Tooltip } from 'react-tooltip';
import { HintProps } from './model';
import { useIsMobile } from '../../../hooks/useMobile';
import { HOVER_CLOSE_DELAY_MS } from '../../../hooks/useHoverIntentClose';

import './style.scss';

export const Hint = (props: HintProps) => {
    const isMobile = useIsMobile();
    if (props.position.top === undefined || props.position.left === undefined) {
        return null;
    }

    return (
        <>
            <a
                id={props.anchor}
                className={`hint-container`}
                style={props.position}
            />
            <Tooltip
                wrapper={'div'}
                openOnClick={isMobile}
                // GH-303: как и остальные подсказки, закрывается не сразу после ухода курсора
                delayHide={isMobile ? undefined : HOVER_CLOSE_DELAY_MS}
                clickable
                portalRoot={document.body}
                positionStrategy="fixed"
                style={{
                    background: '#ffffff',
                    borderRadius: '8px',
                    color: 'black',
                    maxWidth: 'min(360px, calc(100vw - 24px))',
                    boxSizing: 'border-box',
                    overflowWrap: 'anywhere',
                    whiteSpace: 'pre-wrap',
                    zIndex: 1000,
                }}
                anchorSelect={`#${props.anchor}`}
                place={props.hintPosition}
            >
                {props.text}
            </Tooltip>
        </>
    );
};
