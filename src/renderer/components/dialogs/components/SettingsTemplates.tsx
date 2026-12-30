/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2025-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 *
 */

import AppConfig from '-/AppConfig';
import {
  CheckIcon,
  CreateFileIcon,
  ExpandIcon,
  ReloadIcon,
  RemoveIcon,
} from '-/components/CommonIcons';
import { ProLabel } from '-/components/HelperComponents';
import InfoIcon from '-/components/InfoIcon';
import TsButton from '-/components/TsButton';
import TsIconButton from '-/components/TsIconButton';
import TsTextField from '-/components/TsTextField';
import TsToggleButton from '-/components/TsToggleButton';
import TemplatesDropDown from '-/components/dialogs/components/TemplatesDropDown';
import { useNotificationContext } from '-/hooks/useNotificationContext';
import { Pro } from '-/pro';
import { TS } from '-/tagspaces.namespace';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Typography,
} from '@mui/material';
import FormHelperText from '@mui/material/FormHelperText';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import { getUuid } from '@tagspaces/tagspaces-common/utils-io';
import React, { useContext } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {}

function SettingsTemplates(props: Props) {
  const { t } = useTranslation();
  const { showNotification } = useNotificationContext();
  const editedTemplate = React.useRef<TS.FileTemplate>(undefined);
  const [ignored, forceUpdate] = React.useReducer(
    (x: number) => x + 1,
    0,
    undefined,
  );

  const fileTemplatesContext = Pro?.contextProviders?.FileTemplatesContext
    ? useContext<TS.FileTemplatesContextData>(
        Pro.contextProviders.FileTemplatesContext,
      )
    : undefined;
  const templatesArray = fileTemplatesContext?.getTemplates() ?? [
    AppConfig.ExtDefaultFileTemplate,
  ];

  function saveTemplate(key?: string) {
    if (fileTemplatesContext) {
      if (key && editedTemplate.current) {
        fileTemplatesContext.setTemplate(key, editedTemplate.current);
        editedTemplate.current = undefined;
        forceUpdate();
      } else {
        // new template
        const id = getUuid();
        const def = AppConfig.ExtDefaultFileTemplate;
        const temp = {
          id,
          name: 'new template',
          content: def.content,
          fileNameTmpl: def.fileNameTmpl,
        };
        editedTemplate.current = temp;
        fileTemplatesContext.setTemplate(id, temp);
        forceUpdate();
      }
    } else {
      showNotification(
        'Adding new file template is Pro feature',
        'default',
        true,
      );
    }
  }
  function deleteTemplate(key: string) {
    if (fileTemplatesContext && key) {
      fileTemplatesContext.delTemplate(key);
      forceUpdate();
    }
  }
  function cancelSavingTemplate() {
    editedTemplate.current = undefined;
    forceUpdate();
  }

  function currentTemplate(template) {
    return editedTemplate.current && editedTemplate.current.id === template.id
      ? editedTemplate.current
      : template;
  }

  /*  const defaultTemplate =
    templatesArray?.find((t) => t.type === undefined) ||
    AppConfig.ExtDefaultFileTemplate;*/

  function toggleType(template: TS.FileTemplate, type: 'html' | 'md' | 'txt') {
    if (!fileTemplatesContext) return;

    const merged: TS.FileTemplate = { ...template, ...editedTemplate.current };

    if (merged.type === type) {
      // remove the type property from the merged result
      const { type, ...withoutType } = merged;
      editedTemplate.current = withoutType;
    } else {
      // set type to 'html' otherwise
      editedTemplate.current = { ...merged, type };
    }

    forceUpdate();
  }

  return (
    <Box
      sx={{
        overflowX: 'hidden',
        overflowY: 'auto',
        // the padding would move the end of the tab below the footer
        boxSizing: 'border-box',
        height: '100%',
        padding: '10px 10px 20px 10px',
      }}
    >
      <Accordion defaultExpanded>
        <AccordionSummary
          aria-controls={'file-template-content'}
          id="file-template-header"
          data-tid={'fileTemplatesTID'}
        >
          <Typography>{t('core:templatesTab')}</Typography>
          <ProLabel />
          <InfoIcon
            tooltip={
              !!AppConfig.ExtFileTemplates &&
              'Template functionalities are disabled because templates are externally configured'
            }
          ></InfoIcon>
        </AccordionSummary>
        <AccordionDetails>
          <Typography
            variant="caption"
            sx={{ display: 'block', marginTop: '-20px', marginBottom: '10px' }}
          >
            Supported template variables in the template content are:{' '}
            <b>
              {'{'}date{'}'}
            </b>
            ,{' '}
            <b>
              {'{'}time{'}'}
            </b>
            ,{' '}
            <b>
              {'{'}author{'}'}
            </b>{' '}
            and{' '}
            <b>
              {'{'}createdInApp{'}'}
            </b>
            . The file name template supports{' '}
            <b>
              {'{'}timestamp{'}'}, {'{'}author{'}'}
            </b>{' '}
            and{' '}
            <b>
              {'{'}uuid{'}'}
            </b>{' '}
            variable. The last one will generate a unique identifier so the new
            file will get an unique name.
          </Typography>
          <TsButton
            data-tid="addTemplateTID"
            disabled={!!AppConfig.ExtFileTemplates}
            onClick={() => {
              saveTemplate();
            }}
            sx={{ marginBottom: '10px' }}
            startIcon={<CreateFileIcon />}
          >
            {t('addTemplate')}
          </TsButton>
          <TsButton
            data-tid="resetTemplatesTID"
            disabled={!!AppConfig.ExtFileTemplates}
            variant="text"
            onClick={() => {
              fileTemplatesContext.resetTemplates();
              forceUpdate();
            }}
            sx={{
              marginBottom: '10px',
              marginLeft: AppConfig.defaultSpaceBetweenButtons,
            }}
            startIcon={<ReloadIcon />}
          >
            {t('resetTemplates')}
          </TsButton>
          <TemplatesDropDown disabled={!!AppConfig.ExtFileTemplates} />
          <TemplatesDropDown
            disabled={!!AppConfig.ExtFileTemplates}
            fileType="md"
          />
          <TemplatesDropDown
            disabled={!!AppConfig.ExtFileTemplates}
            fileType="txt"
          />
          <TemplatesDropDown
            disabled={!!AppConfig.ExtFileTemplates}
            fileType="html"
          />
        </AccordionDetails>
      </Accordion>
      {templatesArray &&
        templatesArray.map((template) => (
          <Accordion
            defaultExpanded={
              editedTemplate.current &&
              editedTemplate.current.id === template.id
            }
          >
            <AccordionSummary
              expandIcon={<ExpandIcon />}
              aria-controls={template.id + 'content'}
              data-tid={template.id + 'TemplateTID'}
              sx={{
                '& .MuiAccordionSummary-content': { alignItems: 'center' },
              }}
            >
              <Typography>
                {currentTemplate(template).name}
                {template.type ? (
                  <span
                    style={{
                      marginLeft: 5,
                      padding: 2,
                      fontSize: 12,
                      textTransform: 'uppercase',
                      border: '1px solid gray',
                      borderRadius: '3px',
                    }}
                  >
                    {template.type}
                  </span>
                ) : (
                  ''
                )}
                <small>
                  {fileTemplatesContext?.getTemplate(template.type)?.id ===
                  template.id
                    ? ' - ' + t('defaultTemplate')
                    : ''}
                </small>
              </Typography>
              <TsIconButton
                disabled={!Pro || !!AppConfig.ExtFileTemplates}
                aria-label="removeTemplate"
                tooltip={t('core:remove')}
                onClick={(e) => {
                  e.stopPropagation();
                  const result = confirm(
                    'Do you want to remove "' + template.name + '"?',
                  );
                  if (result) {
                    deleteTemplate(template.id);
                  }
                }}
                data-tid={'removeTemplate_' + template.id + 'TID'}
              >
                <RemoveIcon />
              </TsIconButton>
              {editedTemplate.current &&
                editedTemplate.current.id === template.id && (
                  <>
                    {editedTemplate.current.name &&
                      editedTemplate.current.fileNameTmpl && (
                        <TsButton
                          size="small"
                          data-tid="saveTemplateTID"
                          onClick={() => saveTemplate(template.id)}
                        >
                          {t('core:save')}
                        </TsButton>
                      )}
                    <TsButton
                      variant="text"
                      size="small"
                      data-tid={'cancel' + template.id + 'TID'}
                      onClick={() => cancelSavingTemplate()}
                    >
                      {t('core:cancel')}
                    </TsButton>
                  </>
                )}
            </AccordionSummary>
            <AccordionDetails>
              <TsTextField
                fullWidth
                data-tid={'templateName_' + template.id + 'TID'}
                disabled={!Pro || !!AppConfig.ExtFileTemplates}
                label={t('name')}
                error={!currentTemplate(template).name}
                value={currentTemplate(template).name}
                onChange={(e) => {
                  if (fileTemplatesContext) {
                    editedTemplate.current = {
                      ...template,
                      ...editedTemplate.current,
                      name: e.target.value,
                    };
                    forceUpdate();
                  }
                }}
              />
              {!currentTemplate(template).name && (
                <FormHelperText sx={{ marginTop: 0, color: 'red' }}>
                  {t('core:templateNameEmptyError')}
                </FormHelperText>
              )}
              <TsTextField
                fullWidth
                multiline
                rows={2}
                data-tid={'templateDescription_' + template.id + 'TID'}
                disabled={!Pro || !!AppConfig.ExtFileTemplates}
                label={t('core:templateDescription')}
                value={currentTemplate(template).description || ''}
                sx={{ marginTop: '10px' }}
                onChange={(e) => {
                  if (fileTemplatesContext) {
                    editedTemplate.current = {
                      ...template,
                      ...editedTemplate.current,
                      description: e.target.value,
                    };
                    forceUpdate();
                  }
                }}
              />
              <ToggleButtonGroup
                value={currentTemplate(template).type}
                exclusive
                sx={{ marginTop: '10px', marginBottom: '10px' }}
                title={t('core:templateTypeTitle')}
              >
                <TsToggleButton
                  value={false}
                  data-tid="templateMdTypeTID"
                  sx={{
                    borderTopRightRadius: 0,
                    borderBottomRightRadius: 0,
                  }}
                  onClick={() => toggleType(template, 'md')}
                >
                  <div style={{ display: 'flex', textTransform: 'unset' }}>
                    {currentTemplate(template).type === 'md' && <CheckIcon />}
                    &nbsp;&nbsp;MD&nbsp;&nbsp;
                  </div>
                </TsToggleButton>
                <TsToggleButton
                  value={false}
                  data-tid="templateTxtTypeTID"
                  sx={{
                    borderTopRightRadius: 0,
                    borderBottomRightRadius: 0,
                    borderTopLeftRadius: 0,
                    borderBottomLeftRadius: 0,
                  }}
                  onClick={() => toggleType(template, 'txt')}
                >
                  <div style={{ display: 'flex', textTransform: 'unset' }}>
                    {currentTemplate(template).type === 'txt' && <CheckIcon />}
                    &nbsp;TXT&nbsp;
                  </div>
                </TsToggleButton>
                <TsToggleButton
                  value={false}
                  data-tid="templateTxtTypeTID"
                  sx={{
                    borderTopLeftRadius: 0,
                    borderBottomLeftRadius: 0,
                  }}
                  onClick={() => toggleType(template, 'html')}
                >
                  <div style={{ display: 'flex', textTransform: 'unset' }}>
                    {currentTemplate(template).type === 'html' && <CheckIcon />}
                    HTML
                  </div>
                </TsToggleButton>
              </ToggleButtonGroup>
              <TsTextField
                fullWidth
                multiline
                rows={5}
                data-tid={'templateContent_' + template.id + 'TID'}
                disabled={!Pro || !!AppConfig.ExtFileTemplates}
                label={t('core:templateContent')}
                value={currentTemplate(template).content}
                onChange={(e) => {
                  if (fileTemplatesContext) {
                    editedTemplate.current = {
                      ...template,
                      ...editedTemplate.current,
                      content: e.target.value,
                    };
                    forceUpdate();
                  }
                }}
              />
              <TsTextField
                fullWidth
                data-tid={'templateFileName_' + template.id + 'TID'}
                disabled={!Pro || !!AppConfig.ExtFileTemplates}
                error={!currentTemplate(template).fileNameTmpl}
                label={t('fileNameTmpl')}
                placeholder={t('core:templateFileNamePlaceholder')}
                value={currentTemplate(template).fileNameTmpl}
                onChange={(e) => {
                  if (fileTemplatesContext) {
                    editedTemplate.current = {
                      ...template,
                      ...editedTemplate.current,
                      fileNameTmpl: e.target.value,
                    };
                    forceUpdate();
                  }
                }}
              />
              {!currentTemplate(template).fileNameTmpl && (
                <FormHelperText sx={{ marginTop: 0, color: 'red' }}>
                  {t('core:fileNameEmptyError')}
                </FormHelperText>
              )}
            </AccordionDetails>
          </Accordion>
        ))}
    </Box>
  );
}

export default SettingsTemplates;
