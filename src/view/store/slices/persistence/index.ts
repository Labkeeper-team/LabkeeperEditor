import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { ProjectsSort } from '../../../../viewModel/domain/projectsFilter.ts';
import { Language } from '../../../../viewModel/dictionaries';
import { AgentHistoryEntry, Hunk, Program } from '../../../../model/domain.ts';
import { persistenceInitialState } from '../index.ts';
import { withRecentSymbol } from '../../../../viewModel/utils/latexSymbols.ts';
import { createEmptyProgram } from '../../../../model/repository/ProgramRepository.ts';
import { AgentRunMode } from '../../../../model/rpi/agentSocket.ts';
import { AgentCheckpointMode } from '../../../../viewModel/utils/agentCheckpoint.ts';
import type { CompileAfterLoginRequest } from '../../../../viewModel/repository';

export const persistenceSlice = createSlice({
    name: 'persistenceSlice',
    initialState: persistenceInitialState,
    reducers: {
        setCompileAfterLoginRequest(
            state,
            { payload }: PayloadAction<CompileAfterLoginRequest | null>
        ) {
            state.compileAfterLoginRequest = payload;
        },
        setInstructionExpanded(state, { payload }: PayloadAction<boolean>) {
            state.instructionExpanded = payload;
        },
        setLanguage: (state, { payload }: PayloadAction<Language>) => {
            state.language = payload;
        },
        setLastProgram(state, { payload }: PayloadAction<Program>) {
            state.lastProgram = payload;
        },
        clearLastProgram(state) {
            state.lastProgram = createEmptyProgram();
        },
        setGuestAgentHunks(state, { payload }: PayloadAction<Hunk[]>) {
            state.guestAgentHunks = payload;
        },
        setGuestAgentHistory(
            state,
            { payload }: PayloadAction<AgentHistoryEntry[]>
        ) {
            state.guestAgentHistory = payload;
        },
        setLastOpenedProjectUuid(
            state,
            { payload }: PayloadAction<string | undefined>
        ) {
            state.lastOpenedProjectUuid = payload;
        },
        setAgentMaxTokens(state, { payload }: PayloadAction<number>) {
            state.agentMaxTokens = payload;
        },
        setAgentIterations(state, { payload }: PayloadAction<number>) {
            state.agentIterations = payload;
        },
        setAgentCompilationAllowed(state, { payload }: PayloadAction<boolean>) {
            state.agentCompilationAllowed = payload;
        },
        setAgentPdfMarksHidden(state, { payload }: PayloadAction<boolean>) {
            state.agentPdfMarksHidden = payload;
        },
        setAgentRunMode(state, { payload }: PayloadAction<AgentRunMode>) {
            state.agentRunMode = payload;
        },
        setCrossBorderConsentAcceptedLocally(
            state,
            { payload }: PayloadAction<boolean>
        ) {
            state.crossBorderConsentAcceptedLocally = payload;
        },
        setAgentPromptHeight(state, { payload }: PayloadAction<number | null>) {
            state.agentPromptHeight = payload;
        },
        addRecentSymbol(state, { payload }: PayloadAction<string>) {
            state.recentSymbols = withRecentSymbol(
                state.recentSymbols,
                payload
            );
        },
        setSkipClearHistoryConfirm(state, { payload }: PayloadAction<boolean>) {
            state.skipClearHistoryConfirm = payload;
        },
        setAgentCheckpointMode(
            state,
            { payload }: PayloadAction<AgentCheckpointMode>
        ) {
            state.agentCheckpointMode = payload;
        },
        setSkipCheckpointRevertConfirm(
            state,
            { payload }: PayloadAction<boolean>
        ) {
            state.skipCheckpointRevertConfirm = payload;
        },
        setProjectsSort(state, { payload }: PayloadAction<ProjectsSort>) {
            state.projectsSort = payload;
        },
    },
});
export const {
    setCompileAfterLoginRequest,
    setLanguage,
    setInstructionExpanded,
    clearLastProgram,
    setLastProgram,
    setGuestAgentHunks,
    setGuestAgentHistory,
    setLastOpenedProjectUuid,
    setAgentMaxTokens,
    setAgentIterations,
    setAgentCompilationAllowed,
    setAgentPdfMarksHidden,
    setAgentRunMode,
    setCrossBorderConsentAcceptedLocally,
    addRecentSymbol,
    setAgentPromptHeight,
    setSkipClearHistoryConfirm,
    setAgentCheckpointMode,
    setSkipCheckpointRevertConfirm,
    setProjectsSort,
} = persistenceSlice.actions;
