// Industries an audit can be set up for. Only nuclear (10 CFR Part 21, U.S. NRC) is available.
// Terms such as basic component, dedication and substantial safety hazard are nuclear terms
// defined in 10 CFR 21.3 and do not carry over to other industries' rules.
export type Industry = { id: string; name: string; regulation: string; available: boolean; note: string };

export function industries(otherIndustriesDate?: string | null): Industry[] {
  return [
    {
      id: "nuclear",
      name: "Nuclear (U.S. NRC)",
      regulation: "10 CFR Part 21",
      available: true,
      note: "For NRC licensees, applicants and the suppliers and dedicating entities of their basic components.",
    },
    {
      id: "other",
      name: "Other industries",
      regulation: "Aviation (14 CFR), medical devices and food (21 CFR), defense, manufacturing",
      available: false,
      note: `Coming soon. ${otherIndustriesDate ? `Expected ${otherIndustriesDate}.` : "Date to be announced."} These industries have their own defect-reporting rules; 10 CFR Part 21 does not apply to them.`,
    },
  ];
}
