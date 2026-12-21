import { useState } from 'react';
import { FiPlus, FiX } from 'react-icons/fi';
import { validId } from './core.js';
import { relativeMediaFile } from './media.js';
export function Field({ label, value, change, multi = false, ...rest }) {
  const Tag = multi ? 'textarea' : 'input';
  const Wrapper = rest.type === 'number' ? 'div' : 'label';
  return (
    <Wrapper className="qf-field">
      {label}
      {rest.type === 'number' ? (
        <span className="qf-number">
          <Tag
            {...rest}
            aria-label={label}
            value={value ?? ''}
            onChange={(e) => change(e.target.value)}
          />
          {[-1, 1].map((delta) => (
            <button
              type="button"
              key={delta}
              aria-label={(delta < 0 ? 'Decrease ' : 'Increase ') + label}
              disabled={rest.disabled}
              onClick={(e) => {
                const input = e.currentTarget.parentElement.querySelector('input');
                if (input.step === 'any') input.value = String(Number(input.value) + delta);
                else input.stepUp(delta);
                change(input.value);
              }}
            >
              {delta < 0 ? '−' : '+'}
            </button>
          ))}
        </span>
      ) : (
        <Tag {...rest} value={value ?? ''} onChange={(e) => change(e.target.value)} />
      )}
    </Wrapper>
  );
}
export function Options({ label, value, choices, change }) {
  return (
    <label className="qf-field">
      {label}
      <select aria-label={label} value={value ?? ''} onChange={(e) => change(e.target.value)}>
        {choices.map((item) => {
          const [key, title] = Array.isArray(item) ? item : [item, item];
          return (
            <option value={key} key={key}>
              {title}
            </option>
          );
        })}
      </select>
    </label>
  );
}
export function Scalar({ value, change, label = 'Value' }) {
  return typeof value === 'boolean' ? (
    <Options
      label={label}
      value={String(value)}
      choices={['true', 'false']}
      change={(v) => change(v === 'true')}
    />
  ) : (
    <Field
      label={label}
      value={value}
      type={typeof value === 'number' ? 'number' : 'text'}
      change={(v) => change(typeof value === 'number' ? Number(v) : v)}
    />
  );
}
export function Variables({ graph, commit }) {
  const [name, setName] = useState(''),
    [type, setType] = useState('number');
  const s = graph.scenario,
    keys = { ...s.variables, ...s.inventory };
  const change = (group, items) => commit({ ...graph, scenario: { ...s, [group]: items } });
  const group = type === 'item' ? 'inventory' : 'variables';
  return (
    <>
      <h3>State</h3>
      {['variables', 'inventory'].map((k) => (
        <div key={k}>
          <h4>{k}</h4>
          {Object.entries(s[k] ?? {}).map(([id, value]) => (
            <div className="pair" key={id}>
              <Scalar label={id} value={value} change={(v) => change(k, { ...s[k], [id]: v })} />
              <button
                title={'Remove ' + id}
                onClick={() => {
                  const copy = { ...s[k] };
                  delete copy[id];
                  change(k, copy);
                }}
              >
                <FiX />
              </button>
            </div>
          ))}
        </div>
      ))}
      <Field label="Name" value={name} change={setName} />
      <Options
        label="Type"
        value={type}
        choices={['number', 'boolean', 'text', 'item']}
        change={setType}
      />
      <button
        disabled={!validId(name) || Object.hasOwn(keys, name)}
        onClick={() => {
          change(group, {
            ...s[group],
            [name]: type === 'text' ? '' : type === 'boolean' ? false : 0,
          });
          setName('');
        }}
      >
        <FiPlus />
        Add to state
      </button>
    </>
  );
}
export function Rules({ items = [], state, change, effect = false, depth = 0 }) {
  const first = Object.keys(state)[0];
  function replace(i, v) {
    change(items.map((item, k) => (k === i ? v : item)));
  }
  const fresh = (k) => ({ key: k, op: effect ? 'set' : 'eq', value: state[k] });
  return (
    <div className="rules">
      {items.map((item, i) => {
        const mode = item.any ? 'any' : item.all ? 'all' : null;
        const numeric = typeof state[item.key] === 'number';
        return (
          <div className="rule" key={i}>
            <button
              title="Remove rule"
              className="remove"
              onClick={() => change(items.filter((_, k) => k !== i))}
            >
              <FiX />
            </button>
            {mode ? (
              <>
                <b>Match {mode}</b>
                <Rules
                  items={item[mode]}
                  state={state}
                  depth={depth + 1}
                  change={(rows) => replace(i, { [mode]: rows })}
                />
              </>
            ) : (
              <>
                <Options
                  label="Variable"
                  value={item.key}
                  choices={Object.keys(state)}
                  change={(k) => replace(i, fresh(k))}
                />
                <Options
                  label="Operation"
                  value={item.op}
                  choices={
                    effect
                      ? numeric
                        ? ['set', 'add']
                        : ['set']
                      : numeric
                        ? ['eq', 'ne', 'gte', 'lte', 'gt', 'lt']
                        : ['eq', 'ne']
                  }
                  change={(op) => replace(i, { ...item, op })}
                />
                <Scalar value={item.value} change={(value) => replace(i, { ...item, value })} />
              </>
            )}
          </div>
        );
      })}
      {first ? (
        <>
          <button onClick={() => change([...items, fresh(first)])}>
            <FiPlus />
            {effect ? 'Effect' : 'Condition'}
          </button>
          {!effect &&
            depth < 3 &&
            ['any', 'all'].map((k) => (
              <button key={k} onClick={() => change([...items, { [k]: [fresh(first)] }])}>
                + {k}
              </button>
            ))}
        </>
      ) : (
        <p>Declare a variable in State first.</p>
      )}
    </div>
  );
}
export function ScenarioFields({ graph, item, link, patch, setResource }) {
  const d = item.data ?? {},
    state = { ...graph.scenario.variables, ...graph.scenario.inventory };
  return (
    <>
      {link ? (
        <>
          <Field
            label="Priority · lower runs first"
            type="number"
            value={d.priority ?? 0}
            change={(v) => patch({ priority: Number(v) })}
          />
          <label>
            <input
              type="checkbox"
              checked={!!d.otherwise}
              onChange={(e) => patch({ otherwise: e.target.checked, when: [] })}
            />{' '}
            Fallback branch
          </label>
          <label>
            <input
              type="checkbox"
              checked={!!d.hidden}
              onChange={(e) => patch({ hidden: e.target.checked })}
            />{' '}
            Hide when locked
          </label>
          {!d.otherwise && (
            <>
              <h4>Conditions · match all</h4>
              <Rules state={state} items={d.when} change={(when) => patch({ when })} />
            </>
          )}
        </>
      ) : (
        <>
          {item.type === 'dialogue' && (
            <Field label="Speaker" value={d.speaker} change={(speaker) => patch({ speaker })} />
          )}
          <Field
            label="Story text"
            multi
            rows={4}
            value={d.text}
            change={(text) => patch({ text })}
          />
          <Field label="Media cue" value={d.cue} change={(cue) => patch({ cue })} />
          {d.cue && validId(d.cue) && (
            <Field
              label="Relative media file"
              value={graph.resources?.[d.cue]}
              change={(path) => {
                if (relativeMediaFile(path)) setResource(d.cue, path);
              }}
            />
          )}
          {item.type === 'ending' && (
            <Field label="Outcome ID" value={d.outcome} change={(outcome) => patch({ outcome })} />
          )}
        </>
      )}
      {item.type !== 'ending' && (
        <>
          <h4>Effects on exit</h4>
          <Rules effect state={state} items={d.effects} change={(effects) => patch({ effects })} />
        </>
      )}
    </>
  );
}
