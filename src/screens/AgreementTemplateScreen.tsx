import { useState } from 'react'
import { createId } from '../lib/ids'
import { useStore } from '../state/store'
import { Sheet } from '../components/Sheet'
import type { AgreementTemplate } from '../types'

export function AgreementTemplateScreen({ onClose }: { onClose: () => void }) {
  const { data, saveAgreementTemplate } = useStore()
  const [template, setTemplate] = useState<AgreementTemplate>(data.agreementTemplate)

  return (
    <Sheet title="Agreement template" onClose={onClose}>
      <p className="muted template-help">
        This is the document new clients tick and sign. Have a solicitor review the wording before you rely on it.
        Placeholders you can use: {'{{clientName}}'}, {'{{dogs}}'}, {'{{rate}}'}, {'{{businessName}}'}.
      </p>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          saveAgreementTemplate({
            ...template,
            clauses: template.clauses.filter((clause) => clause.label.trim()),
          })
          onClose()
        }}
      >
        <label>
          Title
          <input
            value={template.title}
            onChange={(event) => setTemplate({ ...template, title: event.target.value })}
          />
        </label>
        <label>
          Agreement text
          <textarea
            className="template-body"
            value={template.body}
            onChange={(event) => setTemplate({ ...template, body: event.target.value })}
          />
        </label>

        <div className="section-head">
          <h2>Tick boxes</h2>
          <button
            type="button"
            className="text-btn"
            onClick={() =>
              setTemplate((current) => ({
                ...current,
                clauses: [
                  ...current.clauses,
                  { id: createId('cl'), label: '', required: true },
                ],
              }))
            }
          >
            Add
          </button>
        </div>

        {template.clauses.map((clause, index) => (
          <fieldset key={clause.id} className="dog-fields">
            <legend>Tick {index + 1}</legend>
            <label>
              Wording
              <textarea
                value={clause.label}
                onChange={(event) =>
                  setTemplate((current) => ({
                    ...current,
                    clauses: current.clauses.map((item) =>
                      item.id === clause.id ? { ...item, label: event.target.value } : item,
                    ),
                  }))
                }
              />
            </label>
            <label className="tick-row">
              <input
                type="checkbox"
                checked={clause.required}
                onChange={(event) =>
                  setTemplate((current) => ({
                    ...current,
                    clauses: current.clauses.map((item) =>
                      item.id === clause.id ? { ...item, required: event.target.checked } : item,
                    ),
                  }))
                }
              />
              <span>Required</span>
            </label>
          </fieldset>
        ))}

        <button type="submit" className="primary-btn">
          Save template
        </button>
      </form>
    </Sheet>
  )
}
