import { useState } from 'react';
import { CompileErrorResult } from '../../../../../../model/domain';
import { Typography } from '../../../../../components/typography';
import { ErrorItem } from '../errorItem';
import { colors } from '../../../../../styles/colors';
import { ExpandIcon } from '../../../../../icons';

import './style.scss';
import { useSelector } from 'react-redux';
import { useDictionary } from '../../../../../store/selectors/translations';
import {
    collapseRepeatedErrors,
    describeErrorGroup,
} from '../../../../../../viewModel/utils/compileErrors.ts';

export const ErrorGroupedItem = (props: {
    segmentId: number | null;
    latexFile?: string | null;
    errors: CompileErrorResult[];
}) => {
    const [expanded, setExpanded] = useState(true);
    const dictionary = useSelector(useDictionary);
    const groupTitle = describeErrorGroup(props, dictionary);

    return (
        <div>
            <div
                onClick={() => setExpanded(!expanded)}
                className="error-group-item-container"
            >
                <div style={{ rotate: expanded ? '180deg' : undefined }}>
                    <ExpandIcon height={12} width={12} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'row', gap: 3 }}>
                    <Typography
                        color={colors.gray10}
                        type="body-large"
                        text={groupTitle}
                    />
                    <Typography
                        color={colors.red10}
                        type="body-large"
                        text={`(${props.errors.length})`}
                    />
                </div>
            </div>
            {expanded ? (
                <div
                    style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                        borderLeft: '1px solid black',
                        marginLeft: 4.5,
                        paddingLeft: 13,
                    }}
                >
                    {/* GH-328: одинаковые ошибки одной строкой с числом повторов */}
                    {collapseRepeatedErrors(props.errors).map(
                        ({ error, count }, index) => (
                            <ErrorItem
                                key={`${error.code}-${index}`}
                                code={error.code}
                                payload={error.payload}
                                count={count}
                            />
                        )
                    )}
                </div>
            ) : null}
        </div>
    );
};
