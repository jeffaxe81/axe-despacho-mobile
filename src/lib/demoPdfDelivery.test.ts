import { beforeEach, describe, expect, it, vi } from "vitest";
import { deliverDemoPdf } from "./demoPdfDelivery";
import type { DemoPdfResult } from "./demoSignaturePdf";

const native = vi.hoisted(() => ({
  writeFile: vi.fn(),
  getUri: vi.fn(),
  deleteFile: vi.fn(),
  share: vi.fn(),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true },
}));
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Cache: "CACHE" },
  Filesystem: {
    writeFile: native.writeFile,
    getUri: native.getUri,
    deleteFile: native.deleteFile,
  },
}));
vi.mock("@capacitor/share", () => ({
  Share: { share: native.share },
}));

const pdf: DemoPdfResult = {
  bytes: new Uint8Array([37, 80, 68, 70]),
  filename: "axe-despacho-DEMO-003-demonstracao.pdf",
  pdfSha256: "a".repeat(64),
  sourceSha256: "b".repeat(64),
};

describe("Homologacao sintetica do compartilhamento PDF Android", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    native.writeFile.mockResolvedValue({});
    native.getUri.mockResolvedValue({ uri: "file:///cache/demo.pdf" });
    native.deleteFile.mockResolvedValue(undefined);
    native.share.mockResolvedValue({});
  });

  it("usa exclusivamente cache temporario e remove o mesmo arquivo apos compartilhar", async () => {
    await deliverDemoPdf(pdf);
    expect(native.writeFile).toHaveBeenCalledTimes(1);
    const saved = native.writeFile.mock.calls[0][0];
    expect(saved).toEqual({
      path: expect.stringMatching(/^axe-demo-signature-[a-f0-9-]+\.pdf$/),
      directory: "CACHE",
      data: "JVBERg==",
    });
    expect(native.getUri).toHaveBeenCalledWith({ path: saved.path, directory: "CACHE" });
    expect(native.share).toHaveBeenCalledWith(expect.objectContaining({
      files: ["file:///cache/demo.pdf"],
      text: "DOCUMENTO FICTICIO - SEM VALIDADE JURIDICA",
    }));
    expect(native.deleteFile).toHaveBeenCalledWith({ path: saved.path, directory: "CACHE" });
    expect(native.share.mock.invocationCallOrder[0]).toBeLessThan(native.deleteFile.mock.invocationCallOrder[0]);
  });

  it("remove o arquivo mesmo se a folha de compartilhamento falhar", async () => {
    native.share.mockRejectedValueOnce(new Error("share failure"));
    await expect(deliverDemoPdf(pdf)).rejects.toThrow("share failure");
    const { path } = native.writeFile.mock.calls[0][0];
    expect(native.deleteFile).toHaveBeenCalledWith({ path, directory: "CACHE" });
  });

  it("remove o arquivo se a URI falhar e nao abre compartilhamento", async () => {
    native.getUri.mockRejectedValueOnce(new Error("uri failure"));
    await expect(deliverDemoPdf(pdf)).rejects.toThrow("uri failure");
    expect(native.share).not.toHaveBeenCalled();
    const { path } = native.writeFile.mock.calls[0][0];
    expect(native.deleteFile).toHaveBeenCalledWith({ path, directory: "CACHE" });
  });

  it("sinaliza falha de exclusao apos compartilhamento", async () => {
    native.deleteFile.mockRejectedValueOnce(new Error("cleanup failure"));
    await expect(deliverDemoPdf(pdf)).rejects.toThrow("Nao foi possivel excluir o PDF temporario");
    expect(native.share).toHaveBeenCalledTimes(1);
  });

  it("tenta remover arquivo parcial e nao compartilha se a gravacao falhar", async () => {
    native.writeFile.mockRejectedValueOnce(new Error("write failure"));
    await expect(deliverDemoPdf(pdf)).rejects.toThrow("write failure");
    expect(native.getUri).not.toHaveBeenCalled();
    expect(native.share).not.toHaveBeenCalled();
    const { path } = native.writeFile.mock.calls[0][0];
    expect(native.deleteFile).toHaveBeenCalledWith({ path, directory: "CACHE" });
  });

  it.each(["writeFile", "getUri", "share"] as const)(
    "sinaliza limpeza incerta mesmo com falha anterior em %s",
    async (step) => {
      native[step].mockRejectedValueOnce(new Error("primary failure"));
      native.deleteFile.mockRejectedValueOnce(new Error("cleanup failure"));
      await expect(deliverDemoPdf(pdf)).rejects.toThrow("Nao foi possivel excluir o PDF temporario");
      const { path } = native.writeFile.mock.calls[0][0];
      expect(native.deleteFile).toHaveBeenCalledWith({ path, directory: "CACHE" });
      if (step !== "share") expect(native.share).not.toHaveBeenCalled();
    },
  );

  it("gera nomes temporarios distintos em exportacoes sucessivas", async () => {
    await deliverDemoPdf(pdf);
    await deliverDemoPdf(pdf);
    const paths = native.writeFile.mock.calls.map(([args]) => args.path);
    expect(new Set(paths).size).toBe(2);
    expect(native.deleteFile).toHaveBeenCalledTimes(2);
  });
});
