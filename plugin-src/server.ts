/** Keel server entry. Agent tools and the RPC bridge arrive in phases 4 and 6. */
export default {
  activate(host: { log(msg: string): void }) {
    host.log("genui active");
    return () => host.log("genui stopped");
  },
};
