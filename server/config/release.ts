export function releaseCapabilities() {
  const scope = process.env.VERCEL_ENV;
  const preview = scope === 'preview';
  const productionLike = scope === 'production' ||
    (!preview && (Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production'));
  const workspace = process.env.SOLARIS_PORTFOLIO_ONLY !== '1' &&
    (!productionLike || (scope === 'production' && process.env.SOLARIS_ENABLE_PRODUCTION_WORKSPACE === '1'));
  const inviteRequired = workspace && process.env.SOLARIS_ENABLE_CUSTOMER_INVITES === '1';
  return {
    workspace,
    registration: workspace && (!productionLike || inviteRequired),
    ...(inviteRequired && { inviteRequired: true }),
    ...(preview && workspace && { previewCommunityFixture: true })
  };
}
