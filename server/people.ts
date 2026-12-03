import { listDomainRecords } from "./domain-store";

export type AssurancePerson = {
  id: string;
  name: string;
  title: string;
  roleId: string;
  email: string;
  organization: string;
  active: boolean;
  synthetic: boolean;
  demonstration?: boolean;
};

export async function listAssurancePeople(roleId?: string) {
  const people = await listDomainRecords<AssurancePerson>("person");
  return {
    source: "mysql-domain-records",
    syntheticDirectory: true,
    people: roleId ? people.filter((person) => person.roleId === roleId && person.active) : people.filter((person) => person.active),
  };
}

/**
 * Assignment pickers need a name, role and organization, not a downloadable staff
 * contact list. Only an administrator receives directory email addresses.
 */
export function shapePeopleDirectory<T extends { email?: string }>(directory: { source: string; syntheticDirectory: boolean; people: T[] }, isAdministrator: boolean) {
  if (isAdministrator) return { ...directory, emailVisibility: "administrator" as const };
  return {
    ...directory,
    emailVisibility: "redacted" as const,
    people: directory.people.map(({ email: _email, ...person }) => person),
  };
}
