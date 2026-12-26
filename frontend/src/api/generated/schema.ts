// Généré par `npm run api:contract` ; ne pas éditer.
// Schéma : 36ac517265db2ed1

export type paths = Record<string, never>;
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        ABTestCreateRequest: {
            templateAId: string;
            templateBId: string;
            /** @default 3 */
            generationsPerTemplate?: number;
            /** @default 2 */
            maxDepth?: number;
            /**
             * @default score
             * @enum {string}
             */
            winnerMode?: "score" | "score_thumbs" | "score_cost";
        };
        ABTestCreateResponse: {
            testId: string;
            status: string;
            /** @default 0 */
            current: number;
            /** @default 0 */
            total: number;
        };
        ABTestFeedbackRequest: {
            generationId: string;
            /** @enum {string} */
            thumb: "up" | "down" | "none";
        };
        AIConversationCreateRequest: {
            subject: components["schemas"]["DialogueNodeSubject-Input"] | components["schemas"]["GddQuerySubject-Input"] | components["schemas"]["UiHelpSubject-Input"];
            llm_model_identifier?: string | null;
        };
        AIConversationEstimateRequest: {
            /** @default  */
            content?: string;
        };
        AIConversationExchangeResponse: {
            user_message: components["schemas"]["AIConversationMessageResponse"];
            assistant_message: components["schemas"]["AIConversationMessageResponse"];
        };
        AIConversationGenerationResponse: {
            output_text: string | null;
            output_line: string | null;
            intention: string | null;
            reasoning_summary: string | null;
            model_name: string | null;
            generated_at: string | null;
            request_id: string | null;
            call_id: string | null;
            option_rank: number | null;
            option_count: number | null;
            sources: components["schemas"]["AIConversationSourceResponse"][];
            screen: string | null;
            screen_label: string | null;
        };
        AIConversationMessageCreateRequest: {
            content: string;
        };
        AIConversationMessageResponse: {
            id: string;
            position: number;
            /** @enum {string} */
            role: "user" | "assistant";
            content: string;
            reasoning_summary: string | null;
            llm_call_id: string | null;
            model_name: string | null;
            cost_usd: number | null;
            created_at: string;
            sources: components["schemas"]["AIConversationSourceResponse"][];
        };
        AIConversationPreviewRequest: {
            /** @default  */
            content?: string;
            subject: components["schemas"]["DialogueNodeSubject-Input"] | components["schemas"]["GddQuerySubject-Input"] | components["schemas"]["UiHelpSubject-Input"];
            llm_model_identifier?: string | null;
        };
        AIConversationPreviewResponse: {
            generation: components["schemas"]["AIConversationGenerationResponse"];
            estimate: components["schemas"]["AIConversationTurnEstimate"];
            max_messages: number;
        };
        AIConversationResponse: {
            id: string;
            subject: components["schemas"]["DialogueNodeSubject-Output"] | components["schemas"]["GddQuerySubject-Output"] | components["schemas"]["UiHelpSubject-Output"];
            title: string;
            model_name: string;
            generation: components["schemas"]["AIConversationGenerationResponse"];
            messages: components["schemas"]["AIConversationMessageResponse"][];
            created_at: string;
            updated_at: string;
            max_messages: number;
        };
        AIConversationSourceResponse: {
            key: string;
            /** @enum {string} */
            kind: "fiche" | "guide";
            name: string;
            category: string | null;
            category_label: string | null;
            entry_id: string | null;
            guide_id: string | null;
            section_id: string | null;
        };
        AIConversationSummaryResponse: {
            id: string;
            subject: components["schemas"]["DialogueNodeSubject-Output"] | components["schemas"]["GddQuerySubject-Output"] | components["schemas"]["UiHelpSubject-Output"];
            title: string;
            model_name: string;
            message_count: number;
            created_at: string;
            updated_at: string;
        };
        AIConversationTurnEstimate: {
            model_name: string;
            prompt_tokens: number;
            completion_tokens: number;
            estimated_cost_usd: number;
            estimated_cost_eur: number;
        };
        AcceptNodeRequest: {
            dialogue_id: string;
        };
        AiSlopDetectionOptions: {
            /** @default true */
            include_gpt_isms?: boolean;
            /** @default true */
            include_repetitions?: boolean;
            /** @default true */
            include_generic_phrases?: boolean;
            custom_keywords?: string[];
        };
        AiSlopOccurrenceItem: {
            /** @enum {string} */
            kind: "gpt_ism" | "repetition" | "generic_phrase";
            node_id: string;
            node_display_id: string | null;
            field: string;
            excerpt: string;
            matched_span: string;
            suggestion: string;
            /**
             * @default warning
             * @constant
             */
            severity: "warning";
        };
        AiSlopRepetitionGroup: {
            normalized_phrase: string;
            occurrence_count: number;
            node_ids: string[];
            sample_excerpt: string;
        };
        AllDialoguesCostResponse: {
            dialogues: components["schemas"]["DialogueCostSummaryEntry"][];
            total_dialogues: number;
        };
        AllUserSettingsMap: {
            [key: string]: any;
        };
        ArchivedSceneItem: {
            document_id: string;
            title: string;
            reply_count: number;
            version_count: number;
            readable: boolean;
            /** Format: date-time */
            updated_at: string;
            on_server: boolean;
        };
        ArchivedScenesResponse: {
            scenes: components["schemas"]["ArchivedSceneItem"][];
        };
        AuditLogEntryResponse: {
            id: string;
            created_at: string;
            actor_user_id: string | null;
            actor_username: string;
            action: string;
            target_type: string;
            target_id: string;
            metadata: any;
        };
        AuditLogListResponse: {
            items: components["schemas"]["AuditLogEntryResponse"][];
            total: number;
            page: number;
            page_size: number;
        };
        AuthorProfile: {
            id: string;
            name: string;
            /** @default  */
            description: string;
            /** @default  */
            content: string;
            metadata: components["schemas"]["AuthorProfileMetadata"];
            ownerId: string | null;
            /**
             * @default shared
             * @enum {string}
             */
            visibility: "shared" | "private";
            relation: ("owned" | "team" | "legacy") | null;
        };
        AuthorProfileCreate: {
            name: string;
            /** @default  */
            description?: string;
            /** @default  */
            content?: string;
            /**
             * @default shared
             * @enum {string}
             */
            visibility?: "shared" | "private";
        };
        AuthorProfileMetadata: {
            /** Format: date-time */
            created: string;
            /** Format: date-time */
            modified: string;
        };
        AuthorProfileUpdate: {
            name?: string | null;
            description?: string | null;
            content?: string | null;
            visibility?: ("shared" | "private") | null;
        };
        BatchDownloadRequest: {
            filenames: string[];
            /**
             * @default deflate
             * @enum {string}
             */
            compression?: "store" | "deflate";
            /**
             * @default preserve
             * @enum {string}
             */
            filename_strategy?: "preserve" | "slug";
        };
        BatchExportFailedItemResponse: {
            id: string;
            errors: string[];
        };
        BatchExportPreviewItemResponse: {
            document_id: string;
            filename: string;
            size_bytes: number;
            node_count: number;
            json_preview: string;
            /** @default false */
            json_preview_truncated: boolean;
        };
        BatchExportPreviewRequest: {
            document_ids: string[];
        };
        BatchExportPreviewResponse: {
            items: components["schemas"]["BatchExportPreviewItemResponse"][];
            total_size_bytes: number;
            dialogue_count: number;
        };
        BatchExportRequest: {
            document_ids: string[];
            /** @default false */
            skip_validation?: boolean;
        };
        BatchExportResponse: {
            exported: string[];
            failed: components["schemas"]["BatchExportFailedItemResponse"][];
            /** @default false */
            cancelled: boolean;
            success: boolean;
        };
        BatchGenerateFromNodesJobRequest: {
            max_context_tokens?: number | null;
            reasoning_effort?: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
            system_prompt_override?: string | null;
            game_rules?: string | null;
            max_completion_tokens?: number | null;
            intent_notes?: boolean | null;
            document_id?: string | null;
            parents: components["schemas"]["BatchGenerateParentSpec"][];
            dialogue_nodes?: any[] | null;
            llm_model_identifier?: string | null;
            narrative_tags?: string[] | null;
            author_profile?: string | null;
            max_choices?: number | null;
            choices_mode?: ("free" | "capped") | null;
            resume_job_id?: string | null;
        };
        BatchGenerateFromNodesReport: {
            items: components["schemas"]["BatchGenerateParentItemResponse"][];
            /** @default false */
            cancelled: boolean;
            /** @default  */
            started_at: string;
            /** @default  */
            finished_at: string;
            /** @default 0 */
            ok_count: number;
            /** @default 0 */
            error_count: number;
            /** @default 0 */
            skipped_count: number;
            /** @default 0 */
            total_nodes_generated: number;
        };
        BatchGenerateJobCreateResponse: {
            job_id: string;
            /**
             * @default queued
             * @constant
             */
            status: "queued";
            total: number;
        };
        BatchGenerateJobStatusResponse: {
            job_id: string;
            /** @enum {string} */
            status: "queued" | "running" | "completed" | "cancelled" | "error" | "interrupted";
            /** @default 0 */
            current: number;
            /** @default 0 */
            total: number;
            /** @default  */
            detail: string;
            /** @default false */
            cancelled: boolean;
            error: string | null;
            report: components["schemas"]["BatchGenerateFromNodesReport"] | null;
        };
        BatchGenerateParentItemResponse: {
            parent_node_id: string;
            /** @enum {string} */
            status: "ok" | "error" | "skipped" | "cancelled";
            nodes: any[];
            suggested_connections: components["schemas"]["SuggestedConnectionPayload"][];
            error: string | null;
            warning: string | null;
            generated_choices_count: number | null;
            connected_choices_count: number | null;
            failed_choices_count: number | null;
            total_choices_count: number | null;
            context_gdd_content_fingerprint: string | null;
        };
        BatchGenerateParentSpec: {
            parent_node_id: string;
            parent_node_content: any;
            context_selections?: any;
            /** @default  */
            user_instructions?: string;
            npc_speaker_id?: string | null;
            player_character_id?: string | null;
        };
        BatchValidateJobCreateResponse: {
            job_id: string;
            status: string;
            total: number;
        };
        BatchValidateJobRequest: {
            document_ids: string[];
            resume_job_id?: string | null;
        };
        BatchValidateJobStatusResponse: {
            job_id: string;
            /** @enum {string} */
            status: "queued" | "running" | "completed" | "cancelled" | "error" | "interrupted";
            /** @default 0 */
            current: number;
            /** @default 0 */
            total: number;
            /** @default false */
            cancelled: boolean;
            error: string | null;
            report: components["schemas"]["BatchValidateResponse"] | null;
        };
        BatchValidateRequest: {
            document_ids: string[];
        };
        BatchValidateResponse: {
            items: components["schemas"]["BatchValidationItemResponse"][];
            /** @default false */
            cancelled: boolean;
            started_at: string;
            finished_at: string;
            valid_count: number;
            invalid_count: number;
            skipped_count: number;
        };
        BatchValidationIssueResponse: {
            type: string;
            message: string;
            /** @enum {string} */
            severity: "error" | "warning";
            /** @enum {string} */
            source: "graph" | "schema" | "lore";
            node_id: string | null;
        };
        BatchValidationItemResponse: {
            document_id: string;
            /** @enum {string} */
            status: "valid" | "invalid" | "skipped" | "cancelled" | "denied";
            issues: components["schemas"]["BatchValidationIssueResponse"][];
            /** @default  */
            validated_at: string;
        };
        Body_put_gdd_image_api_v1_gdd_images__entry_id__put: {
            /** Format: binary */
            file: string;
        };
        BudgetResponse: {
            quota: number;
            amount: number;
            percentage: number;
            remaining: number;
        };
        ChangePasswordRequest: {
            current_password: string;
            new_password: string;
        };
        CharacterListResponse: {
            characters: components["schemas"]["CharacterResponse"][];
            total: number;
            page: number | null;
            page_size: number | null;
            total_pages: number | null;
        };
        CharacterResponse: {
            name: string;
            data: any;
        };
        CheckMigrationResponse: {
            needsMigration: components["schemas"]["DocumentMigrationItem"][];
        };
        ChosenFichesStatusResponse: {
            missing: {
                [key: string]: string[];
            };
            sections_gone: {
                [key: string]: string[];
            };
        };
        CollectionCreateRequest: {
            name: string;
            description?: string | null;
            icon?: string | null;
        };
        CollectionDeleteResponse: {
            id: string;
            removed_dialogue_count: number;
        };
        CollectionDialoguesRequest: {
            document_ids: string[];
        };
        CollectionResponse: {
            id: string;
            name: string;
            description: string | null;
            icon: string | null;
            owner_id: string;
            created_at: string;
            updated_at: string;
            dialogue_ids: string[];
        };
        CollectionUpdateRequest: {
            name?: string | null;
            description?: string | null;
            icon?: string | null;
        };
        CommunityListResponse: {
            communities: components["schemas"]["CommunityResponse"][];
            total: number;
            page: number | null;
            page_size: number | null;
            total_pages: number | null;
        };
        CommunityResponse: {
            name: string;
            data: any;
        };
        ContextDroppingCaseItem: {
            /** @enum {string} */
            kind: "context_dropping" | "too_subtle" | "mandatory_missing";
            node_id: string | null;
            node_display_id: string | null;
            context_label: string;
            message: string;
            suggestion: string;
            /** @enum {string} */
            severity: "warning" | "info";
        };
        "ContextDroppingRulesSchema-Input": {
            /**
             * @default strict
             * @enum {string}
             */
            rules_profile?: "strict" | "light";
            tolerance?: number | null;
            mandatory_info?: string[];
            dialogue_type_overrides?: {
                [key: string]: components["schemas"]["DialogueTypeRuleOverride-Input"];
            };
            /** @default 1.0 */
            schema_version?: string;
        };
        "ContextDroppingRulesSchema-Output": {
            /**
             * @default strict
             * @enum {string}
             */
            rules_profile: "strict" | "light";
            tolerance: number | null;
            mandatory_info: string[];
            dialogue_type_overrides: {
                [key: string]: components["schemas"]["DialogueTypeRuleOverride-Output"];
            };
            /** @default 1.0 */
            schema_version: string;
        };
        ContextFieldSuggestionsRequest: {
            element_type: string;
            context: string;
            selected_fields?: string[];
        };
        ContextFieldSuggestionsResponse: {
            element_type: string;
            context: string;
            suggested_fields: string[];
        };
        ContextFieldsResponse: {
            element_type: string;
            fields: {
                [key: string]: components["schemas"]["FieldInfo"];
            };
            total: number;
            unique_fields_by_item: {
                [key: string]: {
                    [key: string]: string;
                };
            };
        };
        ContextOptimizationRules: {
            pinned_entity_keys?: string[];
            /**
             * @default conservative
             * @enum {string}
             */
            strategy?: "conservative" | "aggressive";
            /** @default 50 */
            pre_generation_proxy_warning_threshold_percent?: number;
        };
        ContextPreviewRequest: {
            selected_elements: {
                [key: string]: string[];
            };
            field_configs?: {
                [key: string]: string[];
            } | null;
            /** @default default */
            organization_mode?: string | null;
            scene_instruction?: string | null;
            /** @default 40000 */
            max_tokens?: number;
        };
        ContextPreviewResponse: {
            preview: string;
            tokens: number;
            structured_prompt: any | null;
        };
        ContextRelevanceHistoryEntry: {
            request_id: string;
            node_id: string | null;
            timestamp: string;
            score_percent: number;
            /** @default false */
            low_context_warning: boolean;
            breakdown_by_type: {
                [key: string]: number;
            };
        };
        ContextRelevanceHistoryResponse: {
            dialogue_id: string;
            entries: components["schemas"]["ContextRelevanceHistoryEntry"][];
            total_count: number;
        };
        ContextRelevanceReportResponse: {
            /** @default true */
            record_present: boolean;
            dialogue_id: string;
            node_id: string;
            request_id: string | null;
            score_percent: number;
            breakdown_by_type: {
                [key: string]: number;
            };
            reflected_types: string[];
            weak_types: string[];
            low_context_warning: boolean;
            low_threshold_percent: number;
            method: string;
            computation_ms: number;
            computed_at: string;
            suggestions_hints: string[];
        };
        ContextRule: {
            id: string;
            name: string;
            enabled: boolean;
            priority: number;
            /** @enum {string} */
            conditionOperator: "AND" | "OR";
            conditions: components["schemas"]["RuleCondition-Output"][];
            suggestedTypes: ("character" | "location" | "item" | "species" | "community")[];
            dialogueType: string | null;
            createdAt: string;
            updatedAt: string;
        };
        ContextSectionUsageEntityGroup: {
            entity_type: string;
            entity_label: string;
            sections: components["schemas"]["ContextSectionUsageItem"][];
        };
        ContextSectionUsageFlatItem: {
            entity_type: string;
            entity_label: string;
            section_key: string;
            section_title: string;
            excerpt: string;
            overlap_percent: number;
            status: string;
        };
        ContextSectionUsageItem: {
            section_key: string;
            section_title: string;
            excerpt: string;
            overlap_percent: number;
            status: string;
        };
        ContextSectionUsageReportResponse: {
            /** @default true */
            record_present: boolean;
            dialogue_id: string;
            node_id: string;
            request_id: string | null;
            method: string;
            computation_ms: number;
            computed_at: string;
            reflected_threshold_percent: number;
            entity_groups: components["schemas"]["ContextSectionUsageEntityGroup"][];
            weak_sections: components["schemas"]["ContextSectionUsageFlatItem"][];
            reflected_sections: components["schemas"]["ContextSectionUsageFlatItem"][];
            weak_section_count: number;
            reflected_section_count: number;
            /** @default  */
            generated_plain_preview: string;
            parser_note: string | null;
        };
        "ContextSelection-Input": {
            characters_full?: string[];
            characters_excerpt?: string[];
            locations_full?: string[];
            locations_excerpt?: string[];
            items_full?: string[];
            items_excerpt?: string[];
            species_full?: string[];
            species_excerpt?: string[];
            communities_full?: string[];
            communities_excerpt?: string[];
            dialogues_examples?: string[];
            narrative_structures?: string[];
            chapters?: string[];
            scenes?: string[];
            scene_protagonists?: any | null;
            scene_location?: any | null;
            generation_settings?: any | null;
            gdd_search?: components["schemas"]["GddSearch-Input"] | null;
        };
        "ContextSelection-Output": {
            characters_full: string[];
            characters_excerpt: string[];
            locations_full: string[];
            locations_excerpt: string[];
            items_full: string[];
            items_excerpt: string[];
            species_full: string[];
            species_excerpt: string[];
            communities_full: string[];
            communities_excerpt: string[];
            dialogues_examples: string[];
            narrative_structures: string[];
            chapters: string[];
            scenes: string[];
            scene_protagonists: any | null;
            scene_location: any | null;
            generation_settings: any | null;
            gdd_search?: components["schemas"]["GddSearch-Output"] | null;
        };
        ContextTokenBreakdownRow: {
            entity_type: string;
            mode: string;
            token_count: number;
        };
        CreateRuleRequest: {
            name: string;
            /** @default true */
            enabled?: boolean;
            priority?: number | null;
            /**
             * @default OR
             * @enum {string}
             */
            conditionOperator?: "AND" | "OR";
            conditions: components["schemas"]["RuleCondition-Input"][];
            suggestedTypes: ("character" | "location" | "item" | "species" | "community")[];
            dialogueType?: string | null;
        };
        DefaultFieldConfigResponse: {
            essential_fields: {
                [key: string]: string[];
            };
            default_fields: {
                [key: string]: string[];
            };
        };
        DetectAiSlopRequest: {
            nodes: any[];
            edges: any[];
            options?: components["schemas"]["AiSlopDetectionOptions"] | null;
        };
        DetectAiSlopResponse: {
            summary_gpt_isms: string;
            summary_repetitions: string;
            summary_generic_phrases: string;
            /** @default 0 */
            gpt_ism_occurrence_count: number;
            /** @default 0 */
            gpt_ism_distinct_node_count: number;
            /** @default 0 */
            generic_phrase_occurrence_count: number;
            /** @default 0 */
            repetition_group_count: number;
            occurrences: components["schemas"]["AiSlopOccurrenceItem"][];
            repetition_groups: components["schemas"]["AiSlopRepetitionGroup"][];
            message: string | null;
        };
        DetectContextDroppingOptions: {
            rules_profile?: ("strict" | "light") | null;
            tolerance?: number | null;
            mandatory_info?: string[] | null;
            dialogue_type?: string | null;
            dialogue_type_overrides?: any | null;
        };
        DetectContextDroppingRequest: {
            nodes: any[];
            edges: any[];
            context_selections?: any;
            /** @default  */
            scene_instruction?: string;
            context_text?: string | null;
            options?: components["schemas"]["DetectContextDroppingOptions"] | null;
        };
        DetectContextDroppingResponse: {
            summary: string;
            case_count: number;
            cases: components["schemas"]["ContextDroppingCaseItem"][];
            message: string | null;
            rules_profile_effective: string;
        };
        DialogueCapabilitiesResponse: {
            can_read: boolean;
            can_edit: boolean;
            can_delete: boolean;
            is_owner: boolean;
        };
        DialogueCostResponse: {
            dialogue_id: string;
            total_cost_eur: number;
            node_count: number;
            avg_cost_per_node_eur: number;
            breakdown: components["schemas"]["NodeCostEntry"][];
        };
        DialogueCostSummaryEntry: {
            dialogue_id: string;
            total_cost_eur: number;
            node_count: number;
            avg_cost_per_node_eur: number;
        };
        DialogueMetadataResponse: {
            document_id: string;
            name: string;
            owner_id: string | null;
            owner_username: string | null;
            last_modified_by: string | null;
            last_modified_by_username: string | null;
            created_at: string;
            updated_at: string;
            node_count: number;
            total_cost_eur: number | null;
            cost_per_node_eur: number | null;
        };
        "DialogueNodeSubject-Input": {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "dialogue_node";
            dialogue_id: string;
            node_id: string;
        };
        "DialogueNodeSubject-Output": {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "dialogue_node";
            dialogue_id: string;
            node_id: string;
        };
        DialoguePermissionUserResponse: {
            user_id: string;
            username: string;
        };
        DialoguePermissionsResponse: {
            owner: components["schemas"]["DialoguePermissionUserResponse"];
            co_editors: components["schemas"]["DialogueShareResponse"][];
            can_manage: boolean;
        };
        DialogueQualityCriterionDetail: {
            /** @enum {string} */
            criterion_id: "narrative_coherence" | "characterization" | "agency" | "style";
            label: string;
            score: number;
            /** @default  */
            comment: string;
        };
        DialogueShareCreateRequest: {
            username: string;
        };
        DialogueShareResponse: {
            document_id: string;
            user_id: string;
            username: string;
            /** @default writer */
            permission: string;
            created_at: string;
        };
        "DialogueTypeRuleOverride-Input": {
            rules_profile?: ("strict" | "light") | null;
            tolerance?: number | null;
        };
        "DialogueTypeRuleOverride-Output": {
            rules_profile: ("strict" | "light") | null;
            tolerance: number | null;
        };
        DialogueTypeRulesResponse: {
            dialogueType: string;
            /** @enum {string} */
            source: "specific" | "fallback_global";
            rules: components["schemas"]["ContextRule"][];
        };
        DocumentGetResponse: {
            document: any;
            schemaVersion: string;
            revision: number;
            capabilities: components["schemas"]["DialogueCapabilitiesResponse"] | null;
            saveId: string | null;
        };
        DocumentMigrationItem: {
            documentId: string;
            path: string;
        };
        EditJournalContent: {
            entries?: {
                [key: string]: any;
            };
        };
        EditJournalGetResponse: {
            journal: any;
            revision: number;
        };
        EstimateCostPerNodeBreakdown: {
            choice_index: number | null;
            prompt_tokens: number;
            completion_tokens: number;
            estimated_cost_eur: number;
        };
        EstimateCostRequest: {
            max_context_tokens?: number | null;
            reasoning_effort?: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
            system_prompt_override?: string | null;
            game_rules?: string | null;
            max_completion_tokens?: number | null;
            intent_notes?: boolean | null;
            parent_node_id: string;
            parent_node_content: any;
            user_instructions: string;
            context_selections: any;
            max_choices?: number | null;
            npc_speaker_id?: string | null;
            player_character_id?: string | null;
            narrative_tags?: string[] | null;
            author_profile?: string | null;
            llm_model_identifier?: string | null;
            target_choice_index?: number | null;
            /** @default false */
            generate_all_choices?: boolean;
            target_outcome?: ("critical-failure" | "failure" | "success" | "critical-success") | null;
            dialogue_nodes?: any[] | null;
        };
        EstimateCostResponse: {
            estimated_cost_eur: number;
            prompt_tokens: number;
            completion_tokens: number;
            model_id: string;
            provider: string;
            batch_count: number | null;
            per_node_breakdown: components["schemas"]["EstimateCostPerNodeBreakdown"][] | null;
            alternative_provider: string | null;
            alternative_model_id: string | null;
            alternative_cost_eur: number | null;
            cost_difference_pct: number | null;
        };
        EstimateTokensRequest: {
            user_instructions: string;
            context_selections: components["schemas"]["ContextSelection-Input"];
            npc_speaker_id?: string | null;
            player_character_id?: string | null;
            /** @default 40000 */
            max_context_tokens?: number;
            system_prompt_override?: string | null;
            author_profile?: string | null;
            game_rules?: string | null;
            max_choices?: number | null;
            /**
             * @default free
             * @enum {string}
             */
            choices_mode?: "free" | "capped";
            narrative_tags?: string[] | null;
            vocabulary_config?: {
                [key: string]: string;
            } | null;
            /** @default true */
            include_narrative_guides?: boolean;
            scene_type?: string | null;
            /** @default narrative */
            organization_mode?: string | null;
            previous_dialogue_preview?: string | null;
            in_game_flags?: any[] | null;
            /** @default gpt-6-luna */
            llm_model_identifier?: string;
            max_completion_tokens?: number | null;
            field_configs?: {
                [key: string]: string[];
            } | null;
        };
        EstimateTokensResponse: {
            context_tokens: number;
            /** @default 0 */
            selection_tokens: number;
            context_token_breakdown: components["schemas"]["ContextTokenBreakdownRow"][];
            /** @default  */
            context_breakdown_note: string;
            token_count: number;
            total_estimated_tokens: number | null;
            raw_prompt: string;
            prompt_hash: string;
            structured_prompt: any | null;
            /** @default 350 */
            completion_tokens: number;
            estimated_cost_eur: number | null;
        };
        EvaluateDialogueQualityRequest: {
            nodes: any[];
            edges: any[];
            llm_model_identifier?: string | null;
        };
        EvaluateDialogueQualityResponse: {
            overall_score: number;
            /** @default 1 */
            score_variance_margin: number;
            score_variance_note: string;
            criteria: components["schemas"]["DialogueQualityCriterionDetail"][];
            global_comment: string | null;
            suggestions: string[];
            strengths: string[];
            model_id: string;
            provider: string;
        };
        ExpandTreeParentFailureDetail: {
            parent_id: string;
            round_num: number;
            error: string;
            /** @default expansion_failed */
            error_code: string;
        };
        ExpandTreeRequest: {
            /** @default 40000 */
            max_context_tokens?: number;
            reasoning_effort?: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
            system_prompt_override?: string | null;
            game_rules?: string | null;
            max_completion_tokens?: number | null;
            intent_notes?: boolean | null;
            user_instructions: string;
            context_selections: components["schemas"]["ContextSelection-Input"];
            /** @default 4 */
            max_depth?: number;
            /** @default 3 */
            max_choices?: number;
            npc_speaker_id?: string | null;
            player_character_id?: string | null;
            /** @default gpt-6-luna */
            llm_model_identifier?: string;
            /** @default Dialogue auto */
            title?: string;
            document_id?: string | null;
            /** @default true */
            persist?: boolean;
            /** @default false */
            dry_run?: boolean;
            /** @default first_meeting */
            scene_type?: string | null;
            /** @default true */
            include_narrative_guides?: boolean;
            /** @default narrative */
            organization_mode?: string;
            choices_mode?: ("free" | "capped") | null;
            /** @default false */
            allow_partial?: boolean;
        };
        ExpandTreeResponse: {
            document: any;
            node_count: number;
            llm_calls_estimated: number;
            levels_expanded: number;
            document_id: string;
            failed_parents: string[];
            failed_parent_details: components["schemas"]["ExpandTreeParentFailureDetail"][];
            /**
             * @default complete
             * @enum {string}
             */
            expansion_status: "complete" | "partial";
            validation_warnings: components["schemas"]["SchemaValidationIssueDetail"][];
            cost_usd: number | null;
            /** @default gpt-6-luna */
            llm_model_identifier: string;
        };
        ExportLogEntryResponse: {
            id: string;
            timestamp: string;
            dialogue_id: string;
            filename: string;
            /** @enum {string} */
            export_status: "success" | "failure";
            /** @enum {string} */
            validation_status: "valid" | "invalid" | "skipped";
            cost_eur: number | null;
            file_size_bytes: number | null;
            errors: string[];
            warnings_gdd: any[];
            /** @enum {string} */
            source: "graph" | "library" | "batch" | "unity_export";
        };
        ExportLogsResponse: {
            entries: components["schemas"]["ExportLogEntryResponse"][];
            total_count: number;
            success_count: number;
            failure_count: number;
        };
        ExportPreviewResponse: {
            json_content: string;
            size_bytes: number;
            node_count: number;
            filename: string;
            /** @default true */
            schema_valid: boolean;
            errors: string[];
        };
        FieldInfo: {
            path: string;
            label: string;
            type: string;
            depth: number;
            frequency: number;
            /** @default false */
            suggested: boolean;
            category: string | null;
            importance: string;
            /** @default false */
            is_metadata: boolean;
            /** @default false */
            is_essential: boolean;
            /** @default false */
            is_unique: boolean;
            /** @default false */
            is_in_config: boolean;
            /** @default true */
            is_valid: boolean;
        };
        FlagDefinition: {
            id: string;
            /** @enum {string} */
            type: "bool" | "int" | "float" | "string";
            category: string;
            label: string;
            description: string | null;
            defaultValue: string;
            defaultValueParsed: boolean | number | string | null;
            tags: string[];
            /** @default false */
            isFavorite: boolean;
            semanticType: string | null;
            scope: string | null;
            minValue: boolean | number | string | null;
            maxValue: boolean | number | string | null;
            enumValues: string[];
            /** @default true */
            inUnity: boolean;
        };
        FlagsCatalogResponse: {
            flags: components["schemas"]["FlagDefinition"][];
            total: number;
        };
        FlowCoverageStats: {
            total_nodes: number;
            accessible_count: number;
            dead_end_count: number;
            cul_de_sac_count: number;
            coverage_percentage: number;
        };
        FrontendLogRequest: {
            level: string;
            message: string;
            timestamp?: string | null;
            /** @default frontend */
            logger?: string;
            error?: any | null;
            context?: any | null;
        };
        GameSystemFamily: {
            /** @enum {string} */
            id: "attributes_skills" | "effort" | "reputation";
            label: string;
            description: string;
        };
        GameSystemsIntegrationCatalogResponse: {
            families: components["schemas"]["GameSystemFamily"][];
            runtime_source: components["schemas"]["RuntimeSourceStatus"];
        };
        GddArchiveEntrySchema: {
            id: string;
            created_at: string;
            /** @default 0 */
            size_bytes: number;
            /** @default 0 */
            fiche_count: number;
        };
        GddArchiveRestoreRequest: {
            /** @default true */
            backup_current?: boolean;
        };
        GddArchiveRestoreResponse: {
            /** @default true */
            ok: boolean;
            message: string;
            new_backup_id: string | null;
        };
        GddArchivesListResponse: {
            archives: components["schemas"]["GddArchiveEntrySchema"][];
        };
        GddContentFingerprintRequest: {
            context_selections?: any;
        };
        GddContentFingerprintResponse: {
            fingerprint: string;
        };
        GddEntityHistoryEventPublic: {
            at: string;
            source: string;
            summary: string;
            snapshot: any | null;
            diff_from_previous: string | null;
        };
        GddEntityHistoryResponse: {
            category: string;
            name: string;
            events: components["schemas"]["GddEntityHistoryEventPublic"][];
            diff_hint: string | null;
            previous_snapshot: any | null;
            current_snapshot: any | null;
        };
        GddFicheCategory: {
            key: string;
            label: string;
            singular: string;
            category_file: string;
            count: number;
            fiches: components["schemas"]["GddFicheSummary"][];
        };
        GddFicheDetailResponse: {
            id: string;
            name: string;
            /** @default  */
            type: string;
            /** @default  */
            epithet: string;
            /** @default  */
            occupation: string;
            /** @default  */
            notion_state: string;
            notion_modified_at: string | null;
            synced_at: string | null;
            uses: components["schemas"]["GddFicheUse"][];
            category: string;
            category_file: string;
            /** @default  */
            aliases: string;
            facts: components["schemas"]["GddFicheFact"][];
            sections: components["schemas"]["GddFicheSection"][];
        };
        GddFicheFact: {
            label: string;
            value: string;
        };
        GddFicheSearchHit: {
            id: string;
            category: string;
            category_label: string;
            name: string;
            excerpt: string;
            hits: number;
            in_name: boolean;
        };
        GddFicheSection: {
            title: string;
            text: string;
        };
        GddFicheSummary: {
            id: string;
            name: string;
            /** @default  */
            type: string;
            /** @default  */
            epithet: string;
            /** @default  */
            occupation: string;
            /** @default  */
            notion_state: string;
            notion_modified_at: string | null;
            synced_at: string | null;
            uses: components["schemas"]["GddFicheUse"][];
        };
        GddFicheUse: {
            scene_id: string;
            title: string;
            /** @enum {string} */
            role: "PNJ" | "PJ" | "LIEU" | "FICHE LIÉE";
            reply_count: number;
        };
        GddFichesListResponse: {
            total: number;
            categories: components["schemas"]["GddFicheCategory"][];
        };
        GddFichesSearchResponse: {
            query: string;
            total: number;
            results: components["schemas"]["GddFicheSearchHit"][];
        };
        GddFullSyncCheckpointAbandonResponse: {
            /** @default true */
            ok: boolean;
            /** @default  */
            message: string;
        };
        GddFullSyncCheckpointResponse: {
            /** @default false */
            resumable: boolean;
            /** @default none */
            checkpoint_status: string;
            /** @default false */
            checkpoint_file_present: boolean;
            /** @default 0 */
            orphan_staging_runs: number;
            /** @default  */
            message: string;
            /** @default  */
            staging_run_name: string;
            /** @default  */
            archive_rel: string;
            /** @default 0 */
            sources_total: number;
            /** @default 0 */
            sources_completed: number;
            completed_category_files: string[];
            eligible_category_files: string[];
            /** @default false */
            mirror_promotion_pending: boolean;
        };
        GddFullSyncPauseResponse: {
            /** @default false */
            ok: boolean;
            /** @default  */
            message: string;
        };
        GddImageEntry: {
            version: string;
            /** @enum {string} */
            source: "manual" | "notion";
        };
        GddImageIndexResponse: {
            images: {
                [key: string]: components["schemas"]["GddImageEntry"];
            };
        };
        GddImageUploadResponse: {
            entry_id: string;
            version: string;
            /** @enum {string} */
            source: "manual" | "notion";
        };
        GddLoreFactPayload: {
            entity_name: string;
            category: string;
            gdd_path: string;
            /** @enum {string} */
            vitality: "alive" | "dead";
        };
        GddNotionConnectionTestResponse: {
            ok: boolean;
            message: string;
            bot_id: string | null;
            bot_type: string | null;
        };
        GddNotionDataSourceEntry: {
            id: string;
            name: string;
        };
        GddNotionPreviewDatabaseRequest: {
            category_file: string;
        };
        GddNotionPreviewDatabaseResponse: {
            ok: boolean;
            /** @default  */
            message: string;
            /** @default  */
            category_file: string;
            /** @default  */
            notion_database_id: string;
            /** @default 0 */
            data_sources_count: number;
            data_source_entries: components["schemas"]["GddNotionDataSourceEntry"][];
            /** @default 0 */
            query_total_rows: number;
            /** @default  */
            first_page_id: string;
            property_keys_from_query_row: string[];
            property_keys_from_get_page: string[];
            mapped_record: any | null;
            /** @default false */
            compact_table: boolean;
        };
        "GddNotionSourceSchema-Input": {
            notion_id: string;
            /** @enum {string} */
            kind: "database" | "page";
            category_file: string;
            notion_data_source_ids?: string[];
        };
        "GddNotionSourceSchema-Output": {
            notion_id: string;
            /** @enum {string} */
            kind: "database" | "page";
            category_file: string;
            notion_data_source_ids: string[];
        };
        GddNotionSyncConfigPublic: {
            /** @default 1 */
            schema_version: number;
            /** @default 60 */
            sync_interval_minutes: number;
            /** @default false */
            auto_sync_enabled: boolean;
            sources: components["schemas"]["GddNotionSourceSchema-Output"][];
            included_categories: string[];
            /** @default false */
            mirror_rebuild_on_full_sync: boolean;
            /** @default 10 */
            archive_retention_count: number;
            /** @default false */
            token_configured: boolean;
        };
        GddNotionSyncConfigResponse: {
            config: components["schemas"]["GddNotionSyncConfigPublic"];
        };
        GddNotionSyncConfigUpdate: {
            sync_interval_minutes?: number | null;
            auto_sync_enabled?: boolean | null;
            sources?: components["schemas"]["GddNotionSourceSchema-Input"][] | null;
            included_categories?: string[] | null;
            mirror_rebuild_on_full_sync?: boolean | null;
            archive_retention_count?: number | null;
            notion_token?: string | null;
        };
        GddNotionSyncEntityRequest: {
            name: string;
            /** @default Personnages.json */
            category_file?: string;
        };
        GddNotionSyncEntityResponse: {
            success: boolean;
            message: string;
            query_name: string;
            resolved_name: string | null;
            notion_page_id: string | null;
            gdd_relative_path: string | null;
            last_edited_time: string | null;
        };
        GddNotionSyncProgressResponse: {
            /** @default false */
            active: boolean;
            started_at: string | null;
            force_full: boolean | null;
            mirror_rebuild: boolean | null;
            /** @default idle */
            phase: string;
            /** @default 0 */
            sources_total: number;
            /** @default 0 */
            sources_completed: number;
            /** @default 0 */
            current_source_index: number;
            /** @default  */
            current_category_file: string;
            /** @default 0 */
            pages_total_known: number;
            /** @default 0 */
            pages_processed: number;
            /** @default 0 */
            pages_in_current_source: number;
            /** @default 0 */
            current_page_in_source: number;
            /** @default  */
            current_page_id_short: string;
            /** @default  */
            message: string;
            /** @default false */
            paused: boolean;
        };
        GddNotionSyncRunResponse: {
            success: boolean;
            message: string;
            /** @default 0 */
            updated_entities: number;
            partial_errors: string[];
            /** @default false */
            mirror_promotion_pending: boolean;
        };
        GddNotionSyncStatusResponse: {
            last_started_at: string | null;
            last_finished_at: string | null;
            last_success: boolean | null;
            /** @default  */
            message: string;
            /** @default 0 */
            updated_entities: number;
            partial_errors: string[];
            last_archive_relative: string | null;
            last_mirror_rebuild_used: boolean | null;
            mirror_promotion_pending: boolean | null;
        };
        "GddQuerySubject-Input": {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "gdd_query";
            question: string;
        };
        "GddQuerySubject-Output": {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "gdd_query";
            question: string;
        };
        "GddSearch-Input": {
            selected_elements?: {
                [key: string]: {
                    [key: string]: components["schemas"]["SelectedElement-Input"];
                };
            };
            full_ids?: string[];
            /** @default true */
            searched?: boolean;
            added_region?: string | null;
        };
        "GddSearch-Output": {
            selected_elements: {
                [key: string]: {
                    [key: string]: components["schemas"]["SelectedElement-Output"];
                };
            };
            full_ids: string[];
            /** @default true */
            searched: boolean;
            added_region: string | null;
        };
        GddTraitAxesResponse: {
            entryId: string;
            axes: components["schemas"]["GddTraitAxis"][];
        };
        GddTraitAxis: {
            axis: string;
            positive: string;
            negative: string;
            value: number;
        };
        GenerateNodeJobCancelResponse: {
            success: boolean;
            draft: components["schemas"]["GenerationDraft"];
            cost_engaged_usd: number;
        };
        GenerateNodeRequest: {
            max_context_tokens?: number | null;
            reasoning_effort?: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
            system_prompt_override?: string | null;
            game_rules?: string | null;
            max_completion_tokens?: number | null;
            intent_notes?: boolean | null;
            parent_node_id: string;
            parent_node_content: any;
            user_instructions: string;
            context_selections: any;
            max_choices?: number | null;
            npc_speaker_id?: string | null;
            player_character_id?: string | null;
            narrative_tags?: string[] | null;
            author_profile?: string | null;
            llm_model_identifier?: string | null;
            target_choice_index?: number | null;
            /** @default false */
            generate_all_choices?: boolean;
            target_outcome?: ("critical-failure" | "failure" | "success" | "critical-success") | null;
            /** @default false */
            variant?: boolean;
            dialogue_id?: string | null;
            template_id?: string | null;
            template_name?: string | null;
            dialogue_nodes?: any[] | null;
            choices_mode?: ("free" | "capped") | null;
        };
        GenerateNodeResponse: {
            node: any | null;
            nodes: any[] | null;
            suggested_connections: components["schemas"]["SuggestedConnection"][];
            parent_node_id: string;
            context_gdd_content_fingerprint: string | null;
            batch_count: number | null;
            generated_choices_count: number | null;
            connected_choices_count: number | null;
            failed_choices_count: number | null;
            total_choices_count: number | null;
            warnings: string[] | null;
            intentions: {
                [key: string]: string;
            } | null;
        };
        GenerateUnityDialogueRequest: {
            user_instructions: string;
            context_selections: components["schemas"]["ContextSelection-Input"];
            npc_speaker_id?: string | null;
            player_character_id?: string | null;
            /** @default 40000 */
            max_context_tokens?: number;
            system_prompt_override?: string | null;
            author_profile?: string | null;
            game_rules?: string | null;
            max_choices?: number | null;
            /**
             * @default free
             * @enum {string}
             */
            choices_mode?: "free" | "capped";
            narrative_tags?: string[] | null;
            vocabulary_config?: {
                [key: string]: string;
            } | null;
            /** @default true */
            include_narrative_guides?: boolean;
            scene_type?: string | null;
            /** @default narrative */
            organization_mode?: string | null;
            previous_dialogue_preview?: string | null;
            in_game_flags?: any[] | null;
            /** @default gpt-6-luna */
            llm_model_identifier?: string;
            max_completion_tokens?: number | null;
            reasoning_effort?: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
            reasoning_summary?: "auto" | null;
            dialogue_id?: string | null;
            /** @default false */
            variant?: boolean;
        };
        GenerateUnityDialogueResponse: {
            json_content: string;
            title: string | null;
            raw_prompt: string;
            prompt_hash: string;
            estimated_tokens: number;
            structured_prompt: any | null;
            reasoning_trace: any | null;
        };
        GenerationDraft: {
            /** @default  */
            title: string;
            /** @default  */
            line: string;
            choices: string[];
        };
        GenerationJobCreate: {
            user_instructions: string;
            context_selections: components["schemas"]["ContextSelection-Input"];
            npc_speaker_id?: string | null;
            player_character_id?: string | null;
            /** @default 40000 */
            max_context_tokens?: number;
            system_prompt_override?: string | null;
            author_profile?: string | null;
            game_rules?: string | null;
            max_choices?: number | null;
            /**
             * @default free
             * @enum {string}
             */
            choices_mode?: "free" | "capped";
            narrative_tags?: string[] | null;
            vocabulary_config?: {
                [key: string]: string;
            } | null;
            /** @default true */
            include_narrative_guides?: boolean;
            scene_type?: string | null;
            /** @default narrative */
            organization_mode?: string | null;
            previous_dialogue_preview?: string | null;
            in_game_flags?: any[] | null;
            /** @default gpt-6-luna */
            llm_model_identifier?: string;
            max_completion_tokens?: number | null;
            reasoning_effort?: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
            reasoning_summary?: "auto" | null;
            dialogue_id?: string | null;
            /** @default false */
            variant?: boolean;
        };
        GenerationJobResponse: {
            job_id: string;
            stream_url: string;
            /**
             * @default queued
             * @enum {string}
             */
            status: "queued" | "running";
        };
        GenerationLogEntry: {
            request_id: string;
            timestamp: string;
            node_id: string | null;
            model_name: string;
            prompt_tokens: number;
            completion_tokens: number;
            total_tokens: number;
            estimated_cost: number;
            cost_eur: number;
            duration_ms: number;
            success: boolean;
            error_message: string | null;
            prompt: string | null;
            response: string | null;
            fallback_from: string | null;
            fallback_reason: string | null;
            template_id: string | null;
            template_name: string | null;
        };
        GenerationLogsResponse: {
            entries: components["schemas"]["GenerationLogEntry"][];
            total_count: number;
            total_cost_eur: number;
        };
        "GraphMetadata-Input": {
            title: string;
            node_count: number;
            edge_count: number;
            filename?: string | null;
        };
        "GraphMetadata-Output": {
            title: string;
            node_count: number;
            edge_count: number;
            filename: string | null;
        };
        HTTPValidationError: {
            detail?: components["schemas"]["ValidationError"][];
        };
        HelpGuideListResponse: {
            guides: components["schemas"]["HelpGuideSummaryResponse"][];
        };
        HelpGuideResponse: {
            id: string;
            title: string;
            sections: components["schemas"]["HelpGuideSectionResponse"][];
        };
        HelpGuideSectionResponse: {
            id: string;
            title: string;
            text: string;
        };
        HelpGuideSummaryResponse: {
            id: string;
            title: string;
            sections: {
                [key: string]: string;
            }[];
        };
        ItemListResponse: {
            items: components["schemas"]["ItemResponse"][];
            total: number;
            page: number | null;
            page_size: number | null;
            total_pages: number | null;
        };
        ItemResponse: {
            name: string;
            data: any;
        };
        LLMConfigResponse: {
            config: any;
        };
        LLMModelPatchRequest: {
            display_name?: string | null;
            max_tokens?: number | null;
            default_temperature?: number | null;
            input_price_per_1M?: number | null;
            output_price_per_1M?: number | null;
            pricing_description?: string | null;
        };
        LLMModelResponse: {
            model_identifier: string;
            display_name: string;
            client_type: string;
            max_tokens: number;
        };
        LLMModelUpsertRequest: {
            api_identifier: string;
            display_name: string;
            /** @default openrouter */
            client_type?: string;
            /** @default 32000 */
            max_tokens?: number;
            /** @default 0.7 */
            default_temperature?: number;
            input_price_per_1M?: number | null;
            output_price_per_1M?: number | null;
            pricing_description?: string | null;
        };
        LLMModelsListResponse: {
            models: components["schemas"]["LLMModelResponse"][];
            total: number;
        };
        LLMUsageHistoryResponse: {
            records: components["schemas"]["LLMUsageRecordResponse"][];
            total: number;
            page: number;
            page_size: number;
            total_pages: number;
        };
        LLMUsageRecordResponse: {
            request_id: string;
            timestamp: string;
            model_name: string;
            prompt_tokens: number;
            completion_tokens: number;
            total_tokens: number;
            estimated_cost: number;
            duration_ms: number;
            success: boolean;
            endpoint: string;
            k_variants: number;
            error_message: string | null;
            action: string | null;
            action_label: string;
            account_label: string;
            /** @enum {string} */
            outcome: "success" | "failure" | "interrupted";
            reply: components["schemas"]["UsageReplyResponse"] | null;
        };
        LLMUsageStatisticsResponse: {
            total_tokens: number;
            total_prompt_tokens: number;
            total_completion_tokens: number;
            total_cost: number;
            calls_count: number;
            success_count: number;
            error_count: number;
            interrupted_count: number;
            success_rate: number;
            median_duration_ms: number | null;
            p95_duration_ms: number | null;
            by_action: components["schemas"]["UsageDurationGroupResponse"][];
            by_model: components["schemas"]["UsageDurationGroupResponse"][];
            models: string[];
            accounts: components["schemas"]["UsageAccountOption"][];
            days: components["schemas"]["UsageDayResponse"][];
            previous: components["schemas"]["UsagePreviousPeriod"] | null;
            start_date: string | null;
            end_date: string | null;
            model_name: string | null;
            account: string | null;
        };
        LayoutGetResponse: {
            layout: any;
            revision: number;
        };
        LoadGraphRequest: {
            json_content: string;
        };
        LoadGraphResponse: {
            nodes: any[];
            edges: any[];
            metadata: components["schemas"]["GraphMetadata-Output"];
        };
        LocationListResponse: {
            locations: components["schemas"]["LocationResponse"][];
            total: number;
            page: number | null;
            page_size: number | null;
            total_pages: number | null;
        };
        LocationResponse: {
            name: string;
            data: any;
        };
        LogEntry: {
            timestamp: string;
            level: string;
            logger: string;
            message: string;
            module: string | null;
            function: string | null;
            line: number | null;
            request_id: string | null;
            user_id: string | null;
            endpoint: string | null;
            method: string | null;
            status_code: number | null;
            duration_ms: number | null;
            environment: string | null;
            exception: string | null;
            exception_type: string | null;
        };
        LogFileInfo: {
            filename: string;
            date: string;
            size_bytes: number;
            entry_count: number;
        };
        LogSearchResponse: {
            logs: components["schemas"]["LogEntry"][];
            total: number;
            limit: number;
            offset: number;
        };
        LogStatisticsResponse: {
            total_logs: number;
            date_range: any;
            by_level: any;
            by_day: any;
            by_logger: any;
        };
        LoginRequest: {
            username: string;
            password: string;
        };
        LoreAmbiguityCandidatePayload: {
            name: string;
            category: string;
            gdd_path: string;
        };
        MechanicOccurrenceSchema: {
            node_id: string | null;
            excerpt: string;
            choice_index: number | null;
            choice_key: string | null;
            /** @enum {string} */
            field: "trait" | "test" | "condition" | "effect" | "pose" | "declaration";
            path: string;
            value: string;
        };
        MechanicRenameApplyRequest: {
            /** @enum {string} */
            kind: "trait" | "skill" | "flag";
            from: string;
            to: string;
            /**
             * @default document
             * @enum {string}
             */
            scope?: "document" | "all";
            document_id?: string | null;
            exclude_document_id?: string | null;
            revisions?: {
                [key: string]: number;
            };
        };
        MechanicRenameApplyResponse: {
            /** @enum {string} */
            kind: "trait" | "skill" | "flag";
            source: string;
            target: string;
            results: components["schemas"]["MechanicRenameDocumentResult"][];
            renamed_count: number;
            renamed_documents: number;
        };
        MechanicRenameDocumentPreview: {
            document_id: string;
            title: string;
            count: number;
            revision: number;
            writable: boolean;
            occurrences: components["schemas"]["MechanicOccurrenceSchema"][];
        };
        MechanicRenameDocumentResult: {
            document_id: string;
            title: string;
            /** @enum {string} */
            status: "renamed" | "conflict" | "forbidden" | "unchanged" | "missing";
            count: number;
            revision: number | null;
        };
        MechanicRenamePreviewResponse: {
            /** @enum {string} */
            kind: "trait" | "skill" | "flag";
            source: string;
            target: string;
            documents: components["schemas"]["MechanicRenameDocumentPreview"][];
            total: number;
        };
        MechanicRenameRequest: {
            /** @enum {string} */
            kind: "trait" | "skill" | "flag";
            from: string;
            to: string;
            /**
             * @default document
             * @enum {string}
             */
            scope?: "document" | "all";
            document_id?: string | null;
            exclude_document_id?: string | null;
        };
        NarrativeContextListResponse: {
            items: components["schemas"]["NarrativeContextResponse"][];
            total: number;
        };
        NarrativeContextResponse: {
            name: string;
            /** @enum {string} */
            category: "narrative_structures" | "chapters" | "scenes";
            label: string;
            data: any;
        };
        NarrativeGuidesSyncResponse: {
            success: boolean;
            /** @default 0 */
            dialogue_guide_length: number;
            /** @default 0 */
            narrative_guide_length: number;
            last_sync: string | null;
            error: string | null;
        };
        NodeCostEntry: {
            node_id: string | null;
            timestamp: string;
            model_name: string;
            prompt_tokens: number;
            completion_tokens: number;
            cost_eur: number;
            success: boolean;
            /** @default false */
            deleted: boolean;
            /** @default true */
            node_generation: boolean;
            fallback_from: string | null;
            fallback_reason: string | null;
        };
        NodePromptResponse: {
            raw_prompt: string;
            prompt_tokens: number | null;
            completion_tokens: number | null;
            timestamp: string | null;
            is_historical: boolean;
            message: string | null;
        };
        OptimizeContextChange: {
            entity_type: string;
            entity_name: string;
            /** @enum {string} */
            from_mode: "full" | "excerpt";
            /** @enum {string} */
            to_mode: "full" | "excerpt";
        };
        OptimizeContextEffectReport: {
            changes_by_entity_type: {
                [key: string]: number;
            };
            pinned_entity_keys: string[];
            tokens_before_by_entity_type: {
                [key: string]: number;
            };
            tokens_after_by_entity_type: {
                [key: string]: number;
            };
        };
        OptimizeContextRequest: {
            user_instructions: string;
            context_selections: components["schemas"]["ContextSelection-Input"];
            npc_speaker_id?: string | null;
            player_character_id?: string | null;
            /** @default 40000 */
            max_context_tokens?: number;
            system_prompt_override?: string | null;
            author_profile?: string | null;
            game_rules?: string | null;
            max_choices?: number | null;
            /**
             * @default free
             * @enum {string}
             */
            choices_mode?: "free" | "capped";
            narrative_tags?: string[] | null;
            vocabulary_config?: {
                [key: string]: string;
            } | null;
            /** @default true */
            include_narrative_guides?: boolean;
            scene_type?: string | null;
            /** @default narrative */
            organization_mode?: string | null;
            previous_dialogue_preview?: string | null;
            in_game_flags?: any[] | null;
            /** @default gpt-6-luna */
            llm_model_identifier?: string;
            max_completion_tokens?: number | null;
            field_configs?: {
                [key: string]: string[];
            } | null;
            optimization_rules?: components["schemas"]["ContextOptimizationRules"];
        };
        OptimizeContextResponse: {
            proposed_context_selections: components["schemas"]["ContextSelection-Output"];
            selection_tokens_before: number;
            selection_tokens_after: number;
            tokens_saved: number;
            changes: components["schemas"]["OptimizeContextChange"][];
            effect_report: components["schemas"]["OptimizeContextEffectReport"];
            pre_generation_context_fidelity_proxy_percent: number;
            warnings: string[];
            /** @default false */
            no_op: boolean;
            budget_respected: boolean;
        };
        OptionKeptRequest: {
            dialogue_id: string;
            node_id: string;
            option_rank: number;
            option_count: number;
        };
        OptionKeptResponse: {
            call_id: string;
            option_rank: number;
            option_count: number;
        };
        PatchSceneVersionRequest: {
            name: string | null;
        };
        PrebuiltAuthorProfile: {
            id: string;
            name: string;
            /** @default  */
            description: string;
            /** @default  */
            content: string;
        };
        PrebuiltTemplate: {
            id: string;
            name: string;
            /** @default  */
            description: string;
            /** @default Général */
            category: string;
            /** @default 📋 */
            icon: string;
            gddSystem: string;
            sceneTypeHint: string;
            /** @default  */
            objectif: string;
            /** @default  */
            casUsage: string;
            examples: string[];
            /** Format: date-time */
            addedAt: string;
            configuration: components["schemas"]["TemplateConfiguration-Output"];
        };
        PresetMetadata: {
            /** Format: date-time */
            created: string;
            /** Format: date-time */
            modified: string;
        };
        PresetValidationResult: {
            valid: boolean;
            warnings: string[];
            obsoleteRefs: string[];
            resolvedRefs: {
                [key: string]: string;
            };
        };
        PreviewPromptRequest: {
            user_instructions: string;
            context_selections: components["schemas"]["ContextSelection-Input"];
            npc_speaker_id?: string | null;
            player_character_id?: string | null;
            /** @default 40000 */
            max_context_tokens?: number;
            system_prompt_override?: string | null;
            author_profile?: string | null;
            game_rules?: string | null;
            max_choices?: number | null;
            /**
             * @default free
             * @enum {string}
             */
            choices_mode?: "free" | "capped";
            narrative_tags?: string[] | null;
            vocabulary_config?: {
                [key: string]: string;
            } | null;
            /** @default true */
            include_narrative_guides?: boolean;
            scene_type?: string | null;
            /** @default narrative */
            organization_mode?: string | null;
            previous_dialogue_preview?: string | null;
            in_game_flags?: any[] | null;
            /** @default gpt-6-luna */
            llm_model_identifier?: string;
            max_completion_tokens?: number | null;
            field_configs?: {
                [key: string]: string[];
            } | null;
        };
        PreviewPromptResponse: {
            raw_prompt: string;
            prompt_hash: string;
            structured_prompt: any | null;
        };
        PromptPreviewItem: {
            name: string;
            tokens: number;
            role: ("PNJ" | "PJ" | "LIEU" | "LIÉE") | null;
            category: string | null;
            mode: ("full" | "excerpt") | null;
            tag: string | null;
            chosen?: boolean | null;
            fiche_id?: string | null;
        };
        PromptPreviewResponse: {
            sections: components["schemas"]["PromptPreviewSection"][];
            prompt_tokens: number;
            completion_tokens: number;
            estimated_cost_eur: number;
            model_id: string;
            max_context_tokens: number;
            context_budget_auto: boolean;
            reasoning_effort: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
            raw_prompt: string;
            structured_prompt: any | null;
            abridged_fiches?: string[] | null;
            removed_fiches?: string[] | null;
        };
        PromptPreviewSection: {
            /** @enum {string} */
            key: "scene" | "linked" | "path" | "author_profile" | "technical";
            label: string;
            tokens: number;
            items: components["schemas"]["PromptPreviewItem"][];
        };
        PutDocumentRequest: {
            document: any;
            revision: number;
            /**
             * @default draft
             * @enum {string}
             */
            validationMode?: "draft" | "export";
            /** @default false */
            createOnly?: boolean;
            /** @default false */
            mustExist?: boolean;
            versionOrigin?: ("lot" | "rename" | "restore" | "merge" | "conflict") | null;
            saveId?: string | null;
            afterSaveId?: string | null;
        };
        PutDocumentResponse: {
            revision: number;
            validationReport: components["schemas"]["ValidationErrorItem"][];
            flagThresholdWarnings: string[];
        };
        PutEditJournalRequest: {
            journal: components["schemas"]["EditJournalContent"];
            revision: number;
        };
        PutEditJournalResponse: {
            revision: number;
        };
        PutLayoutRequest: {
            layout: any;
            revision: number;
        };
        PutLayoutResponse: {
            revision: number;
        };
        RefreshTokenRequest: {
            refresh_token?: string | null;
        };
        RegionListResponse: {
            regions: string[];
            total: number;
        };
        RejectNodeRequest: {
            dialogue_id: string;
        };
        RewriteSpanEstimate: {
            prompt_tokens: number;
            completion_tokens: number;
            estimated_cost_usd: number;
            estimated_cost_eur: number;
            model_id: string;
        };
        RewriteSpanRequest: {
            max_context_tokens?: number | null;
            reasoning_effort?: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
            system_prompt_override?: string | null;
            game_rules?: string | null;
            max_completion_tokens?: number | null;
            intent_notes?: boolean | null;
            dialogue_id: string;
            node_id: string;
            /** @enum {string} */
            field: "line" | "choice";
            choice_id?: string | null;
            text: string;
            start: number;
            end: number;
            /** @default  */
            instruction?: string;
            context_selections?: any;
            npc_speaker_id?: string | null;
            player_character_id?: string | null;
            narrative_tags?: string[] | null;
            author_profile?: string | null;
            llm_model_identifier?: string | null;
            dialogue_nodes?: any[] | null;
        };
        RewriteSpanResponse: {
            variants: string[];
            call_id: string | null;
            cost_usd: number;
            cost_eur: number;
            model_id: string;
        };
        "RuleCondition-Input": {
            /** @enum {string} */
            entityType: "character" | "location" | "item" | "species" | "community";
            entityName?: string | null;
        };
        "RuleCondition-Output": {
            /** @enum {string} */
            entityType: "character" | "location" | "item" | "species" | "community";
            entityName: string | null;
        };
        RuntimeSourceStatus: {
            /** @enum {string} */
            status: "connected" | "disconnected" | "unknown";
            label: string;
            editing_blocked: boolean;
            message: string;
        };
        SaveGraphRequest: {
            nodes: any[];
            edges: any[];
            metadata: components["schemas"]["GraphMetadata-Input"];
            seq?: number | null;
            document_id?: string | null;
            dialogue_flags?: any[] | null;
        };
        SaveGraphResponse: {
            success: boolean;
            filename: string;
            json_content: string;
            ack_seq: number | null;
            last_seq: number | null;
        };
        SceneArchiveItem: {
            id: string;
            /** Format: date-time */
            created_at: string;
            size_bytes: number;
            readable: boolean;
            scene_count: number | null;
            /** @default 0 */
            unreadable_scene_count: number;
            has_author_data: boolean;
            kept_as: ("daily" | "monthly") | null;
        };
        SceneBackupRemoteStatus: {
            /** @enum {string} */
            status: "off" | "pending" | "sending" | "sent" | "failed";
            at: string | null;
            reason: string | null;
        };
        SceneBackupsResponse: {
            archives: components["schemas"]["SceneArchiveItem"][];
            late: boolean;
            late_days: number | null;
            failure: string | null;
            running: boolean;
            remote: components["schemas"]["SceneBackupRemoteStatus"];
        };
        SceneCastMember: {
            name: string;
            /** @enum {string} */
            role: "npc" | "pc";
            entry_id: string | null;
        };
        SceneLotAppliedRequest: {
            keys: string[];
        };
        SceneLotCreateRequest: {
            max_context_tokens?: number | null;
            reasoning_effort?: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
            system_prompt_override?: string | null;
            game_rules?: string | null;
            max_completion_tokens?: number | null;
            intent_notes?: boolean | null;
            dialogue_nodes: any[];
            parents?: components["schemas"]["BatchGenerateParentSpec"][];
            parent_defaults?: components["schemas"]["SceneLotParentDefaults"] | null;
            busy_slots?: components["schemas"]["SceneLotSlotRef"][];
            llm_model_identifier?: string | null;
            narrative_tags?: string[] | null;
            author_profile?: string | null;
            max_choices?: number | null;
            choices_mode?: ("free" | "capped") | null;
            dialogue_id: string;
            slot_keys?: string[];
            resume_job_id?: string | null;
        };
        SceneLotFilters: {
            /** @default true */
            skip_empty_responses?: boolean;
            /** @default true */
            skip_unreached?: boolean;
            max_depth?: number | null;
        };
        SceneLotJobResponse: {
            job_id: string;
            dialogue_id: string;
            /** @enum {string} */
            status: "queued" | "running" | "completed" | "cancelled" | "interrupted" | "abandoned" | "error";
            /** @default 0 */
            current: number;
            /** @default 0 */
            total: number;
            /** @default  */
            detail: string;
            /** @default false */
            cancelled: boolean;
            /** @default false */
            busy: boolean;
            error: string | null;
            model_id: string | null;
            /** @default  */
            created_at: string;
            stopped_at: string | null;
            slots: components["schemas"]["SceneSlotPayload"][];
            results: {
                [key: string]: components["schemas"]["SceneLotSlotResult"];
            };
            /** @default 0 */
            prompt_tokens: number;
            /** @default 0 */
            completion_tokens: number;
            /** @default 0 */
            estimated_cost_eur: number;
            /** @default 0 */
            spent_cost_eur: number;
        };
        SceneLotListResponse: {
            job: components["schemas"]["SceneLotJobResponse"] | null;
        };
        SceneLotParentDefaults: {
            context_selections?: any;
            /** @default  */
            user_instructions?: string;
            npc_speaker_id?: string | null;
            player_character_id?: string | null;
        };
        SceneLotParentEstimate: {
            parent_node_id: string;
            slot_count: number;
            prompt_tokens_per_slot: number;
            completion_tokens_per_slot: number;
        };
        SceneLotPreviewRequest: {
            max_context_tokens?: number | null;
            reasoning_effort?: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
            system_prompt_override?: string | null;
            game_rules?: string | null;
            max_completion_tokens?: number | null;
            intent_notes?: boolean | null;
            dialogue_nodes: any[];
            parents?: components["schemas"]["BatchGenerateParentSpec"][];
            parent_defaults?: components["schemas"]["SceneLotParentDefaults"] | null;
            busy_slots?: components["schemas"]["SceneLotSlotRef"][];
            llm_model_identifier?: string | null;
            narrative_tags?: string[] | null;
            author_profile?: string | null;
            max_choices?: number | null;
            choices_mode?: ("free" | "capped") | null;
            /**
             * @default scene
             * @enum {string}
             */
            scope?: "choice" | "node" | "level" | "scene";
            parent_node_id?: string | null;
            choice_index?: number | null;
            filters?: components["schemas"]["SceneLotFilters"];
        };
        SceneLotPreviewResponse: {
            counts: components["schemas"]["SceneLotScopeCounts"];
            scopes: components["schemas"]["SceneLotScopeCounts"][];
            slots: components["schemas"]["SceneSlotPayload"][];
            parents: components["schemas"]["SceneLotParentEstimate"][];
            prompt_tokens: number;
            completion_tokens: number;
            estimated_cost_usd: number;
            estimated_cost_eur: number;
            model_id: string;
        };
        SceneLotScopeCounts: {
            /** @enum {string} */
            scope: "choice" | "node" | "level" | "scene";
            slot_count: number;
            raw_count: number;
            removed_empty: number;
            removed_unreached: number;
            removed_both: number;
            removed_depth: number;
            /** @default 0 */
            removed_busy: number;
        };
        SceneLotSlotRef: {
            parent_node_id: string;
            choice_key: string;
            outcome_rank?: number | null;
        };
        SceneLotSlotResult: {
            key: string;
            /** @enum {string} */
            status: "ok" | "error" | "skipped";
            response: any | null;
            call_id: string | null;
            /** @default 0 */
            cost_usd: number;
            error: string | null;
            /** @default  */
            finished_at: string;
            /** @default false */
            applied: boolean;
        };
        SceneRecoveryResponse: {
            /** @enum {string} */
            outcome: "recreated" | "version_added";
            version_name: string;
            owner_kept: boolean;
            can_open: boolean;
        };
        SceneReviewEstimate: {
            prompt_tokens: number;
            completion_tokens: number;
            estimated_cost_usd: number;
            estimated_cost_eur: number;
            model_id: string;
        };
        SceneReviewNote: {
            node_id: string;
            /** @enum {string} */
            field: "line" | "choice";
            choice_id: string | null;
            start: number;
            end: number;
            excerpt: string;
            id: string;
            /** @enum {string} */
            kind: "quality" | "language" | "slop";
            title: string;
            comment: string;
            related: components["schemas"]["SceneReviewPassage"][];
        };
        SceneReviewPassage: {
            node_id: string;
            /** @enum {string} */
            field: "line" | "choice";
            choice_id: string | null;
            start: number;
            end: number;
            excerpt: string;
        };
        SceneReviewRequest: {
            max_context_tokens?: number | null;
            reasoning_effort?: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
            system_prompt_override?: string | null;
            game_rules?: string | null;
            max_completion_tokens?: number | null;
            intent_notes?: boolean | null;
            dialogue_id: string;
            dialogue_nodes: any[];
            context_selections?: any;
            npc_speaker_id?: string | null;
            player_character_id?: string | null;
            narrative_tags?: string[] | null;
            author_profile?: string | null;
            llm_model_identifier?: string | null;
        };
        SceneReviewResponse: {
            notes: components["schemas"]["SceneReviewNote"][];
            reviewed_at: string;
            call_id: string | null;
            cost_usd: number;
            cost_eur: number;
            model_id: string;
        };
        SceneSlotPayload: {
            key: string;
            parent_node_id: string;
            choice_index: number;
            outcome: string | null;
            outcome_rank: number | null;
            level: number | null;
            /** @default false */
            empty_response: boolean;
            /** @default  */
            choice_key: string;
        };
        SceneVersionItem: {
            at: string;
            by: string | null;
            id: string;
            /** @enum {string} */
            origin: "writing" | "deletion" | "lot" | "rename" | "restore" | "merge" | "conflict" | "backup";
            name: string | null;
            replyCount: number;
        };
        SceneVersionListResponse: {
            current: components["schemas"]["SceneVersionStamp"] | null;
            versions: components["schemas"]["SceneVersionItem"][];
        };
        SceneVersionResponse: {
            version: components["schemas"]["SceneVersionItem"];
            document: any;
            scene: any | null;
            layout: any | null;
        };
        SceneVersionStamp: {
            at: string;
            by: string | null;
        };
        SchemaValidationIssueDetail: {
            code: string;
            message: string;
            path: string | null;
            node_id: string | null;
        };
        "SectionFilters-Input": {
            include?: string[];
            exclude?: string[];
            reason?: string | null;
            passages?: {
                [key: string]: string[];
            };
        };
        "SectionFilters-Output": {
            include: string[];
            exclude: string[];
            reason: string | null;
            passages: {
                [key: string]: string[];
            };
        };
        SelectContextEstimateResponse: {
            max_cost_eur: number;
        };
        SelectContextRequest: {
            user_instructions: string;
            hints?: {
                [key: string]: string[];
            };
            hints_mode?: {
                [key: string]: "full" | "excerpt";
            };
            exclude?: string[];
            /** @default 1 */
            expansion_radius?: number;
            /** @default 15000 */
            max_tokens_target?: number;
            seed?: number | null;
            search_id?: string | null;
            dialogue_id?: string | null;
        };
        SelectContextResponse: {
            selected_elements: {
                [key: string]: {
                    [key: string]: components["schemas"]["SelectedElement-Output"];
                };
            };
            trace: components["schemas"]["SelectionTrace"];
            context: any;
            /** @default 0 */
            cost_eur: number;
        };
        "SelectedElement-Input": {
            id: string;
            name?: string | null;
            /** @enum {string} */
            mode: "full" | "excerpt";
            section_filters?: components["schemas"]["SectionFilters-Input"] | null;
            justification: components["schemas"]["SelectionJustification-Input"];
            sections?: components["schemas"]["SelectedSection-Input"][];
            /** @default false */
            sections_chosen?: boolean;
        };
        "SelectedElement-Output": {
            id: string;
            name: string | null;
            /** @enum {string} */
            mode: "full" | "excerpt";
            section_filters: components["schemas"]["SectionFilters-Output"] | null;
            justification: components["schemas"]["SelectionJustification-Output"];
            sections: components["schemas"]["SelectedSection-Output"][];
            /** @default false */
            sections_chosen: boolean;
        };
        "SelectedSection-Input": {
            path: string;
            title: string;
            /** @default false */
            added?: boolean;
        };
        "SelectedSection-Output": {
            path: string;
            title: string;
            /** @default false */
            added: boolean;
        };
        SelectionDecision: {
            /** @enum {string} */
            action: "kept" | "discarded" | "note";
            element: string;
            detail: string;
        };
        "SelectionJustification-Input": {
            /** @enum {string} */
            reason: "hint_explicit" | "mentioned_explicitly" | "related_to_selection" | "deduction" | "system_rule";
            proof?: string | null;
        };
        "SelectionJustification-Output": {
            /** @enum {string} */
            reason: "hint_explicit" | "mentioned_explicitly" | "related_to_selection" | "deduction" | "system_rule";
            proof: string | null;
        };
        SelectionTrace: {
            seed: number | null;
            decisions: components["schemas"]["SelectionDecision"][];
            /** @default 0 */
            candidates: number;
            /** @default 0 */
            passages: number;
            /** @default 0 */
            prompt_tokens: number;
            /** @default 0 */
            completion_tokens: number;
            /** @default 0 */
            duration_ms: number;
            max_tokens_target: number;
            /** @default 0 */
            context_tokens: number;
            /** @default 0 */
            over_target_tokens: number;
            fallback_reason: ("token_limit" | "time_limit" | "tools_unsupported" | "llm_error" | "no_submission" | "cancelled") | null;
            fallback_detail: string | null;
        };
        SimulateFlowRequest: {
            nodes: any[];
            edges: any[];
        };
        SimulateFlowResponse: {
            dead_ends: components["schemas"]["ValidationErrorDetail"][];
            cul_de_sacs: components["schemas"]["ValidationErrorDetail"][];
            coverage: components["schemas"]["FlowCoverageStats"] | null;
        };
        SkillCheckCatalogEntrySchema: {
            id: string;
            label: string;
        };
        SkillCheckCatalogResponse: {
            attributes: components["schemas"]["SkillCheckCatalogEntrySchema"][];
            skills: components["schemas"]["SkillCheckCatalogEntrySchema"][];
        };
        SpeciesListResponse: {
            species: components["schemas"]["SpeciesResponse"][];
            total: number;
            page: number | null;
            page_size: number | null;
            total_pages: number | null;
        };
        SpeciesResponse: {
            name: string;
            data: any;
        };
        SubLocationListResponse: {
            sub_locations: string[];
            total: number;
            region_name: string;
        };
        SuggestedConnection: {
            from: string;
            to: string;
            via_choice_index: number | null;
            /** @default choice */
            connection_type: string;
        };
        SuggestedConnectionPayload: {
            from: string;
            to: string;
            via_choice_index: number | null;
            /** @default choice */
            connection_type: string;
        };
        SuggestionItem: {
            /** @enum {string} */
            type: "character" | "location" | "item" | "species" | "community";
            name: string;
        };
        SuggestionsRequest: {
            /** @enum {string} */
            trigger_type: "character" | "location" | "item" | "species" | "community";
            trigger_name: string;
            already_selected?: components["schemas"]["ContextSelection-Input"] | null;
            dialogue_type?: string | null;
        };
        SuggestionsResponse: {
            suggestions: components["schemas"]["SuggestionItem"][];
        };
        Template: {
            id: string;
            name: string;
            /** @default  */
            description: string;
            /** @default Général */
            category: string;
            /** @default 📋 */
            icon: string;
            metadata: components["schemas"]["PresetMetadata"];
            configuration: components["schemas"]["TemplateConfiguration-Output"];
            history: components["schemas"]["TemplateHistoryEntry"][];
            ownerId: string | null;
            /**
             * @default shared
             * @enum {string}
             */
            visibility: "shared" | "private";
            relation: ("owned" | "team" | "legacy") | null;
            ownerUsername: string | null;
            sharedByUsername: string | null;
        };
        "TemplateConfiguration-Input": {
            characters?: string[];
            locations?: string[];
            region: string;
            subLocation?: string | null;
            sceneType: string;
            /** @default  */
            instructions?: string;
            fieldConfigs?: {
                [key: string]: string[];
            } | null;
            contextSelections?: any | null;
            selectedRegion?: string | null;
            selectedSubLocations?: string[] | null;
            topP?: number | null;
            reasoningEffort?: string | null;
            maxCompletionTokens?: number | null;
            maxChoices?: number | null;
            llmModel?: string | null;
            contextDroppingRules?: components["schemas"]["ContextDroppingRulesSchema-Input"] | null;
            llmProvider?: string | null;
            temperature?: number | null;
        };
        "TemplateConfiguration-Output": {
            characters: string[];
            locations: string[];
            region: string;
            subLocation: string | null;
            sceneType: string;
            /** @default  */
            instructions: string;
            fieldConfigs: {
                [key: string]: string[];
            } | null;
            contextSelections: any | null;
            selectedRegion: string | null;
            selectedSubLocations: string[] | null;
            topP: number | null;
            reasoningEffort: string | null;
            maxCompletionTokens: number | null;
            maxChoices: number | null;
            llmModel: string | null;
            contextDroppingRules: components["schemas"]["ContextDroppingRulesSchema-Output"] | null;
            llmProvider: string | null;
            temperature: number | null;
        };
        TemplateCreate: {
            name: string;
            /** @default  */
            description?: string;
            /** @default Général */
            category?: string;
            /** @default 📋 */
            icon?: string;
            configuration: components["schemas"]["TemplateConfiguration-Input"];
            /**
             * @default shared
             * @enum {string}
             */
            visibility?: "shared" | "private";
        };
        TemplateCreateResponse: {
            id: string;
            name: string;
            /** @default  */
            description: string;
            /** @default Général */
            category: string;
            /** @default 📋 */
            icon: string;
            metadata: components["schemas"]["PresetMetadata"];
            configuration: components["schemas"]["TemplateConfiguration-Output"];
            history: components["schemas"]["TemplateHistoryEntry"][];
            ownerId: string | null;
            /**
             * @default shared
             * @enum {string}
             */
            visibility: "shared" | "private";
            relation: ("owned" | "team" | "legacy") | null;
            ownerUsername: string | null;
            sharedByUsername: string | null;
            warnings: string[];
        };
        TemplateFilePathsResponse: {
            system_prompt_path: string;
            scene_instructions_dir: string;
            author_profiles_dir: string;
            config_dir: string;
        };
        TemplateHistoryEntry: {
            /** Format: date-time */
            at: string;
            /** @enum {string} */
            action: "created" | "updated" | "restored";
        };
        TemplateSuggestionItem: {
            /** @enum {string} */
            source: "custom" | "prebuilt" | "marketplace";
            id: string;
            name: string;
            /** @default  */
            description: string;
            /** @default Général */
            category: string;
            /** @default 📋 */
            icon: string;
            score: number;
            reasons: string[];
            configuration: components["schemas"]["TemplateConfiguration-Output"];
            relation: ("owned" | "team" | "legacy") | null;
            sceneTypeHint: string | null;
            gddSystem: string | null;
            objectif: string | null;
            casUsage: string | null;
            examples: string[] | null;
            addedAt: string | null;
        };
        TemplateSuggestionRequest: {
            /** @default  */
            instructions?: string;
            /** @default  */
            sceneType?: string;
            characters?: string[];
            locations?: string[];
        };
        TemplateUpdate: {
            name?: string | null;
            description?: string | null;
            category?: string | null;
            icon?: string | null;
            configuration?: components["schemas"]["TemplateConfiguration-Input"] | null;
            visibility?: ("shared" | "private") | null;
        };
        TemplateVersionSummary: {
            id: string;
            at: string;
            name: string;
            instructionsPreview: string;
        };
        TokenResponse: {
            access_token: string;
            /** @default bearer */
            token_type: string;
            expires_in: number;
        };
        TraitCatalogEntrySchema: {
            label: string;
            aliases: string[];
            /** @default  */
            axis: string;
            /** @default  */
            sphere: string;
            /** @enum {string} */
            pole: "positive" | "negative";
        };
        TraitCatalogResponse: {
            traits: components["schemas"]["TraitCatalogEntrySchema"][];
        };
        "UiHelpSubject-Input": {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "ui_help";
            question: string;
            /** @enum {string} */
            screen: "scene.script" | "scene.graphe" | "scene.jouer" | "accueil" | "fiches" | "reglages" | "profils";
            shortcuts?: string[];
        };
        "UiHelpSubject-Output": {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "ui_help";
            question: string;
            /** @enum {string} */
            screen: "scene.script" | "scene.graphe" | "scene.jouer" | "accueil" | "fiches" | "reglages" | "profils";
            shortcuts: string[];
        };
        UnityDialogueListResponse: {
            dialogues: components["schemas"]["UnityDialogueMetadata"][];
            total: number;
            page: number | null;
            page_size: number | null;
            total_pages: number | null;
        };
        UnityDialogueMetadata: {
            filename: string;
            file_path: string;
            size_bytes: number;
            modified_time: string;
            created_at: string | null;
            node_count: number | null;
            title: string | null;
            edge_count: number | null;
            reply_count: number | null;
            excerpt: string | null;
            pending_count: number | null;
            open_slot_count: number | null;
            empty_choice_count: number | null;
            cast: components["schemas"]["SceneCastMember"][] | null;
            place_name: string | null;
            place_tint: string | null;
            place_entry_id: string | null;
            scene_entry_id: string | null;
            speaker_entries: {
                [key: string]: string;
            } | null;
            speakers: string[] | null;
            search_text: string | null;
            owner_id: string | null;
            owner_username: string | null;
            total_cost_eur: number | null;
            last_modified_by: string | null;
            last_modified_by_username: string | null;
            /** @default 0 */
            share_count: number;
            capabilities: components["schemas"]["DialogueCapabilitiesResponse"] | null;
        };
        UnityDialogueReadResponse: {
            filename: string;
            json_content: string;
            title: string | null;
            size_bytes: number;
            modified_time: string;
            capabilities: components["schemas"]["DialogueCapabilitiesResponse"] | null;
        };
        UnitySchemaReferenceResponse: {
            version: string;
            source_path: string;
            required_root_fields: string[];
            sections: components["schemas"]["UnitySchemaSectionSummary"][];
        };
        UnitySchemaSectionSummary: {
            name: string;
            description: string;
            required_fields: string[];
        };
        UpdateBudgetRequest: {
            quota: number;
        };
        UpdateRuleRequest: {
            name?: string | null;
            enabled?: boolean | null;
            priority?: number | null;
            conditionOperator?: ("AND" | "OR") | null;
            conditions?: components["schemas"]["RuleCondition-Input"][] | null;
            suggestedTypes?: ("character" | "location" | "item" | "species" | "community")[] | null;
            dialogueType?: string | null;
        };
        UsageAccountOption: {
            value: string;
            label: string;
        };
        UsageDayResponse: {
            calls_count: number;
            success_count: number;
            error_count: number;
            interrupted_count: number;
            median_duration_ms: number | null;
            total_cost: number;
            date: string;
            cost_by_model: components["schemas"]["UsageModelCost"][];
        };
        UsageDurationGroupResponse: {
            key: string | null;
            label: string;
            calls_count: number;
            median_duration_ms: number | null;
            p95_duration_ms: number | null;
        };
        UsageModelCost: {
            model: string;
            cost: number;
        };
        UsagePreviousPeriod: {
            calls_count: number;
            success_count: number;
            error_count: number;
            interrupted_count: number;
            median_duration_ms: number | null;
            total_cost: number;
            start_date: string;
            end_date: string;
            p95_duration_ms: number | null;
        };
        UsageReplyResponse: {
            /** @enum {string} */
            state: "present" | "missing" | "forbidden";
            dialogue_id: string | null;
            node_id: string | null;
            scene_title: string | null;
            node_title: string | null;
        };
        UserCreate: {
            username: string;
            /** Format: email */
            email: string;
            password: string;
        };
        UserSettingsMap: any;
        UserUpdate: {
            role?: ("admin" | "writer") | null;
            is_active?: boolean | null;
        };
        ValidateGraphRequest: {
            nodes: any[];
            edges: any[];
            document?: any | null;
        };
        ValidateGraphResponse: {
            valid: boolean;
            errors: components["schemas"]["ValidationErrorDetail"][];
            warnings: components["schemas"]["ValidationErrorDetail"][];
        };
        ValidateLoreExplicitRequest: {
            nodes: any[];
            edges: any[];
            context_selections?: any;
            /** @default  */
            scene_instruction?: string;
            gdd_lore_facts?: components["schemas"]["GddLoreFactPayload"][];
        };
        ValidateLoreExplicitResponse: {
            valid: boolean;
            errors: components["schemas"]["ValidationErrorDetail"][];
            warnings: components["schemas"]["ValidationErrorDetail"][];
            contradiction_count: number;
            nodes_with_contradictions_count: number;
            /** @default 0 */
            potential_warnings_count: number;
            /** @default 0 */
            nodes_with_potential_warnings_count: number;
            /** @default 0 */
            ambiguity_warnings_count: number;
            /** @default 0 */
            nodes_with_ambiguity_warnings_count: number;
            summary: string;
            summary_explicit_only: string;
        };
        ValidateSchemaRequest: {
            nodes: any[];
            edges: any[];
            dialogue_flags?: any[] | null;
        };
        ValidateSchemaResponse: {
            is_valid: boolean;
            errors: string[];
            error_count: number;
            warnings: components["schemas"]["SchemaValidationIssueDetail"][];
            structured_errors: components["schemas"]["SchemaValidationIssueDetail"][];
        };
        ValidationError: {
            loc: (string | number)[];
            msg: string;
            type: string;
            input?: any;
            ctx?: any;
        };
        ValidationErrorDetail: {
            type: string;
            node_id: string | null;
            message: string;
            /** @default error */
            severity: string;
            target: string | null;
            cycle_path: string | null;
            cycle_nodes: string[] | null;
            cycle_id: string | null;
            gdd_reference: string | null;
            lore_subtype: string | null;
            lore_warning_key: string | null;
            ambiguity_candidates: components["schemas"]["LoreAmbiguityCandidatePayload"][] | null;
            referenced_flag_id: string | null;
            suggested_flag_id: string | null;
        };
        ValidationErrorItem: {
            code: string;
            message: string;
            /** @default  */
            path: string;
        };
        VocabularyStatsResponse: {
            total: number;
            "by_popularit\u00E9": {
                [key: string]: number;
            };
        };
        VocabularySyncResponse: {
            success: boolean;
            /** @default 0 */
            terms_count: number;
            last_sync: string | null;
            error: string | null;
        };
        api__schemas__auth__UserResponse: {
            id: string;
            username: string;
            email: string | null;
            /** @enum {string} */
            role: "admin" | "writer" | "guest";
            is_active: boolean;
        };
        api__schemas__users__UserResponse: {
            id: string;
            username: string;
            email: string;
            role: string;
            is_active: boolean;
            created_at: string;
            updated_at: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;
