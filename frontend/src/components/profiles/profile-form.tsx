"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { employmentTypes, profileSchema, workTypes } from "@job-bid/shared";
import type { Profile } from "@job-bid/shared";
import { Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import { readable } from "@/components/common/actions";
import { Button, DialogFrame, Field, Input } from "@/components/ui/primitives";

type ProfileInput = z.infer<typeof profileSchema>;
const empty: ProfileInput = {
  name: "",
  address: null,
  email_address: null,
  phone_number: null,
  linkedin_url: null,
  github_url: null,
  website_url: null,
  experience: [],
  education: [],
  certification: [],
  main_skills: [],
};
const linkFields = [
  ["linkedin_url", "LinkedIn"],
  ["github_url", "GitHub"],
  ["website_url", "Portfolio or website"],
] as const;
const experienceKeys = [
  ["company", "Company"],
  ["position", "Position"],
  ["location", "Location"],
] as const;
const experienceDetails = [
  ["responsibilities", "Responsibilities"],
  ["achievements", "Achievements"],
  ["technologies", "Technologies"],
  ["projects", "Projects"],
] as const;
const educationKeys = [
  ["school", "School"],
  ["degree", "Degree"],
  ["field", "Field"],
  ["location", "Location"],
] as const;
const nullable = (value: string | null) => (value ?? "").trim() || null;

export function ProfileForm({
  profile,
  pending,
  error,
  onSave,
  onClose,
}: {
  profile?: Profile;
  pending: boolean;
  error?: string;
  onSave: (input: ProfileInput) => void;
  onClose: () => void;
}) {
  const form = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: profile
      ? {
          name: profile.name,
          address: profile.address,
          email_address: profile.email_address,
          phone_number: profile.phone_number,
          linkedin_url: profile.linkedin_url ?? null,
          github_url: profile.github_url ?? null,
          website_url: profile.website_url ?? null,
          experience: profile.experience,
          education: profile.education,
          certification: profile.certification,
          main_skills: profile.main_skills,
        }
      : empty,
  });
  const experience = useFieldArray({
    control: form.control,
    name: "experience",
  });
  const education = useFieldArray({ control: form.control, name: "education" });
  const certification = useFieldArray({
    control: form.control,
    name: "certification",
  });
  const skills = useWatch({ control: form.control, name: "main_skills" });
  const [skill, setSkill] = useState("");
  const [skillError, setSkillError] = useState("");
  const {
    register,
    formState: { errors },
  } = form;

  function addSkill() {
    const next = skill.trim();
    if (!next) return;
    if (
      skills.some((existing) => existing.toLowerCase() === next.toLowerCase())
    ) {
      setSkillError("That skill is already listed.");
      return;
    }
    form.setValue("main_skills", [...skills, next], { shouldValidate: true });
    setSkill("");
    setSkillError("");
  }

  return (
    <DialogFrame
      open
      title={profile ? "Edit profile" : "Create profile"}
      wide
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <form
        noValidate
        onSubmit={form.handleSubmit(onSave)}
        className="form-stack"
      >
        <section className="form-stack">
          <h3>Personal information</h3>
          <div className="form-grid">
            <Field label="Name" error={errors.name?.message}>
              <Input {...register("name")} />
            </Field>
            <Field label="Email address" error={errors.email_address?.message}>
              <Input
                type="email"
                {...register("email_address", { setValueAs: nullable })}
              />
            </Field>
            <Field label="Phone number" error={errors.phone_number?.message}>
              <Input
                type="tel"
                {...register("phone_number", { setValueAs: nullable })}
              />
            </Field>
            <Field label="Address" error={errors.address?.message}>
              <Input {...register("address", { setValueAs: nullable })} />
            </Field>
            {linkFields.map(([key, label]) => (
              <Field
                key={key}
                label={`${label} (optional)`}
                error={errors[key]?.message}
              >
                <Input
                  type="url"
                  maxLength={400}
                  {...register(key, { setValueAs: nullable })}
                />
              </Field>
            ))}
          </div>
        </section>
        <section className="editor-section">
          <SectionHead
            title="Work experience"
            addLabel="Add experience"
            onAdd={() =>
              experience.append({
                company: "",
                position: "",
                location: "",
                work_type: "remote",
                employment_type: "full_time",
                from: "",
                to: null,
              })
            }
          />
          {experience.fields.map((entry, index) => (
            <div className="editor-entry" key={entry.id}>
              <EntryHead
                title={`Experience ${index + 1}`}
                onRemove={() => experience.remove(index)}
              />
              <div className="form-grid">
                {experienceKeys.map(([key, label]) => (
                  <Field
                    key={key}
                    label={label}
                    error={errors.experience?.[index]?.[key]?.message}
                  >
                    <Input {...register(`experience.${index}.${key}`)} />
                  </Field>
                ))}
                <Field
                  label="Work type"
                  error={errors.experience?.[index]?.work_type?.message}
                >
                  <select
                    className="ui-select"
                    {...register(`experience.${index}.work_type`)}
                  >
                    {!workTypes.includes(entry.work_type) && (
                      <option value={entry.work_type}>{entry.work_type}</option>
                    )}
                    {workTypes.map((type) => (
                      <option key={type} value={type}>
                        {readable(type)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label="Employment type"
                  error={errors.experience?.[index]?.employment_type?.message}
                >
                  <select
                    className="ui-select"
                    {...register(`experience.${index}.employment_type`)}
                  >
                    {!employmentTypes.includes(entry.employment_type) && (
                      <option value={entry.employment_type}>
                        {entry.employment_type}
                      </option>
                    )}
                    {employmentTypes.map((type) => (
                      <option key={type} value={type}>
                        {readable(type)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label="From"
                  error={errors.experience?.[index]?.from?.message}
                >
                  <Input
                    type="month"
                    {...register(`experience.${index}.from`)}
                  />
                </Field>
                <Field
                  label="To (optional)"
                  error={errors.experience?.[index]?.to?.message}
                >
                  <Input
                    type="month"
                    {...register(`experience.${index}.to`, {
                      setValueAs: nullable,
                    })}
                  />
                </Field>
              </div>
              <details>
                <summary>Responsibilities, projects, and technologies</summary>
                <div className="form-stack">
                  <Field
                    label="Role description"
                    error={errors.experience?.[index]?.description?.message}
                  >
                    <textarea
                      className="ui-textarea"
                      rows={3}
                      {...register(`experience.${index}.description`)}
                    />
                  </Field>
                  {experienceDetails.map(([key, label]) => {
                    const path = `experience.${index}.${key}` as const;
                    return (
                      <Field
                        key={path}
                        label={label}
                        error={
                          errors.experience?.[index]?.[key]?.message ??
                          errors.experience?.[index]?.[key]?.find?.(Boolean)
                            ?.message
                        }
                      >
                        <Controller
                          control={form.control}
                          name={path}
                          render={({ field }) => (
                            <textarea
                              className="ui-textarea"
                              rows={3}
                              placeholder="One entry per line"
                              name={field.name}
                              ref={field.ref}
                              onBlur={field.onBlur}
                              defaultValue={field.value?.join("\n")}
                              onChange={(event) =>
                                field.onChange(
                                  event.target.value
                                    .split(/\r?\n/)
                                    .map((line) => line.trim())
                                    .filter(Boolean),
                                )
                              }
                            />
                          )}
                        />
                      </Field>
                    );
                  })}
                </div>
              </details>
            </div>
          ))}
        </section>
        <section className="editor-section">
          <SectionHead
            title="Education"
            addLabel="Add education"
            onAdd={() =>
              education.append({
                school: "",
                degree: "",
                field: "",
                location: "",
                from: "",
                to: null,
              })
            }
          />
          {education.fields.map((entry, index) => (
            <div className="editor-entry" key={entry.id}>
              <EntryHead
                title={`Education ${index + 1}`}
                onRemove={() => education.remove(index)}
              />
              <div className="form-grid">
                {educationKeys.map(([key, label]) => (
                  <Field
                    key={key}
                    label={label}
                    error={errors.education?.[index]?.[key]?.message}
                  >
                    <Input {...register(`education.${index}.${key}`)} />
                  </Field>
                ))}
                <Field
                  label="From"
                  error={errors.education?.[index]?.from?.message}
                >
                  <Input
                    type="month"
                    {...register(`education.${index}.from`)}
                  />
                </Field>
                <Field
                  label="To (optional)"
                  error={errors.education?.[index]?.to?.message}
                >
                  <Input
                    type="month"
                    {...register(`education.${index}.to`, {
                      setValueAs: nullable,
                    })}
                  />
                </Field>
              </div>
            </div>
          ))}
        </section>
        <section className="editor-section">
          <SectionHead
            title="Certifications"
            addLabel="Add certification"
            onAdd={() =>
              certification.append({ certification_name: "", issued_date: "" })
            }
          />
          {certification.fields.map((entry, index) => (
            <div className="editor-entry" key={entry.id}>
              <EntryHead
                title={`Certification ${index + 1}`}
                onRemove={() => certification.remove(index)}
              />
              <div className="form-grid">
                <Field
                  label="Certification name"
                  error={
                    errors.certification?.[index]?.certification_name?.message
                  }
                >
                  <Input
                    {...register(`certification.${index}.certification_name`)}
                  />
                </Field>
                <Field
                  label="Issued date"
                  error={errors.certification?.[index]?.issued_date?.message}
                >
                  <Input
                    type="date"
                    {...register(`certification.${index}.issued_date`)}
                  />
                </Field>
              </div>
            </div>
          ))}
        </section>
        <section className="editor-section">
          <Field
            label="Main skills"
            error={skillError || errors.main_skills?.message}
          >
            <Input
              value={skill}
              placeholder="Type a skill and press Enter"
              maxLength={70}
              onChange={(event) => {
                setSkill(event.target.value);
                setSkillError("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addSkill();
                }
              }}
            />
          </Field>
          <div className="skill-cluster">
            {skills.map((entry) => (
              <button
                className="skill skill-remove"
                type="button"
                key={entry}
                aria-label={`Remove ${entry}`}
                onClick={() =>
                  form.setValue(
                    "main_skills",
                    skills.filter((item) => item !== entry),
                  )
                }
              >
                {entry}
                <X size={13} />
              </button>
            ))}
          </div>
        </section>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <Button flavor="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save profile"}
          </Button>
        </div>
      </form>
    </DialogFrame>
  );
}

function SectionHead({
  title,
  addLabel,
  onAdd,
}: {
  title: string;
  addLabel: string;
  onAdd: () => void;
}) {
  return (
    <div className="editor-section-head">
      <h3>{title}</h3>
      <Button flavor="secondary" onClick={onAdd}>
        <Plus size={15} />
        {addLabel}
      </Button>
    </div>
  );
}
function EntryHead({
  title,
  onRemove,
}: {
  title: string;
  onRemove: () => void;
}) {
  return (
    <div className="editor-entry__header">
      <strong>{title}</strong>
      <Button
        flavor="ghost"
        className="icon-button row-delete"
        aria-label={`Remove ${title.toLowerCase()}`}
        onClick={onRemove}
      >
        <Trash2 size={16} />
      </Button>
    </div>
  );
}
