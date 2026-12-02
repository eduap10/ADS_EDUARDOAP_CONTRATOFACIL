package br.edu.contratofacil.bean;

import br.edu.contratofacil.dao.*;
import br.edu.contratofacil.model.*;
import br.edu.contratofacil.service.DocumentoService;
import jakarta.annotation.PostConstruct;
import jakarta.faces.application.FacesMessage;
import jakarta.faces.context.FacesContext;
import jakarta.faces.view.ViewScoped;
import jakarta.inject.Named;
import java.io.Serializable;
import java.sql.SQLException;
import java.util.*;
import java.util.logging.Level;
import java.util.logging.Logger;

@Named("contratoBean")
@ViewScoped
/**
 * Responsabilidade da camada de apresentação.
 * Conduz a emissão de contratos: escolhe colaborador, tipo e modelo,
 *  * monta a prévia com as tags e persiste o documento gerado.
 *  * Não confundir com ModeloContratoBean, que edita o texto-base reutilizável.
 */
public class ContratoBean implements Serializable {
    private static final long serialVersionUID = 1L;
    private static final Logger LOG = Logger.getLogger(ContratoBean.class.getName());

    private String pesquisa = "";
    private Long idEdicao;
    private Long modeloOriginalId;
    private Contrato edicao = new Contrato();
    private List<Contrato> lista = new ArrayList<>();
    private List<Colaborador> colaboradores = new ArrayList<>();
    private List<ModeloContrato> modelos = new ArrayList<>();
    private List<TipoContrato> tipos = new ArrayList<>();
    private String htmlPrevia = "";

    @PostConstruct
    public void iniciar() {
        carregarOpcoes();
        pesquisar();
    }

    private void carregarOpcoes() {
        try {
            colaboradores = new ColaboradorDAO().listar("");
            modelos = new ModeloContratoDAO().listar("");
            tipos = new TipoContratoDAO().listar(false);
        } catch (SQLException e) { erro(e); }
    }

    public void pesquisar() {
        try { lista = new ContratoDAO().listar(pesquisa); }
        catch (SQLException e) {
            lista = new ArrayList<>();
            erro(e);
        }
    }

    public void carregarEdicao() {
        if (idEdicao == null) return;
        try {
            Contrato encontrado = new ContratoDAO().buscar(idEdicao);
            if (encontrado == null) {
                aviso(FacesMessage.SEVERITY_ERROR, "Contrato não encontrado.");
                return;
            }
            edicao = encontrado;
            modeloOriginalId = encontrado.getModeloId();
            atualizarPrevia();
        } catch (SQLException e) { erro(e); }
    }

    public void selecionarTipo() {
        edicao.setModeloId(null);
        htmlPrevia = "";
        try { modelos = new ModeloContratoDAO().listar(""); }
        catch (SQLException e) { erro(e); }
        if (edicao.getTipoId() != null && getModelosDoTipo().isEmpty())
            aviso(FacesMessage.SEVERITY_INFO, "Nenhum modelo cadastrado para este tipo de contrato.");
    }

    // Permite escolher o modelo primeiro, sem dispensar a compatibilidade de tipo.
    public void selecionarModelo() {
        if (edicao.getModeloId() != null && edicao.getTipoId() == null) {
            for (ModeloContrato m : modelos) {
                if (Objects.equals(m.getId(), edicao.getModeloId())) { edicao.setTipoId(m.getTipoId()); break; }
            }
        }
        atualizarPrevia();
    }

    public void atualizarPrevia() {
        htmlPrevia = "";
        try {
            String conteudo = null;
            if (edicao.getId() != null && Objects.equals(modeloOriginalId, edicao.getModeloId())) {
                // A prévia respeita o texto congelado na geração anterior.
                conteudo = edicao.getConteudo();
            } else if (edicao.getModeloId() != null) {
                ModeloContrato modelo = new ModeloContratoDAO().buscar(edicao.getModeloId());
                if (modelo != null && Objects.equals(modelo.getTipoId(), edicao.getTipoId())) {
                    conteudo = modelo.getConteudo();
                }
            }
            if (conteudo == null) return;
            Colaborador colaborador = edicao.getColaboradorId() == null
                ? null : new ColaboradorDAO().buscar(edicao.getColaboradorId());
            if (colaborador == null) {
                // O conteúdo de um canvas é um protocolo de armazenamento, não HTML.
                // Mesmo sem ficha selecionada, renderizamos a folha com os campos
                // ainda não informados, em vez de exibir "CFCANVAS1" na tela.
                htmlPrevia = DocumentoService.preencher(conteudo, null);
            } else {
                htmlPrevia = DocumentoService.preencher(conteudo, colaborador,
                        new ConfiguracaoDocumentoDAO().buscarLogo(),
                        br.edu.contratofacil.service.AssinaturaService.combinar(
                            new TagPersonalizadaDAO().valores(colaborador), edicao, colaborador));
            }
        } catch (IllegalArgumentException e) {
            aviso(FacesMessage.SEVERITY_ERROR, "Não foi possível interpretar o conteúdo do modelo.");
        } catch (SQLException e) { erro(e); }
    }

    public String gerar() {
        if (edicao.getColaboradorId() == null) {
            aviso(FacesMessage.SEVERITY_WARN, "Selecione o colaborador.");
            return null;
        }
        try {
            Colaborador colaborador = new ColaboradorDAO().buscar(edicao.getColaboradorId());
            if (colaborador == null) {
                aviso(FacesMessage.SEVERITY_WARN, "Colaborador não encontrado.");
                return null;
            }
            if (edicao.getModeloId() != null) {
                ModeloContrato modelo = new ModeloContratoDAO().buscar(edicao.getModeloId());
                if (modelo == null || !Objects.equals(modelo.getTipoId(), edicao.getTipoId())) {
                    aviso(FacesMessage.SEVERITY_WARN, "Selecione um modelo válido para esse tipo.");
                    return null;
                }
                // Contratos já emitidos preservam a versão do texto, a menos que o modelo seja trocado.
                if (edicao.getId() == null || !Objects.equals(modeloOriginalId, edicao.getModeloId())) {
                    edicao.setConteudo(DocumentoService.sanitizar(modelo.getConteudo()));
                    edicao.setCategoria(modelo.getCategoria());
                }
                if (edicao.getTitulo() == null || edicao.getTitulo().isBlank()) {
                    edicao.setTitulo(modelo.getTitulo());
                }
            } else if (edicao.getId() == null || modeloOriginalId != null
                    || edicao.getConteudo() == null || edicao.getConteudo().isBlank()) {
                aviso(FacesMessage.SEVERITY_WARN, "Selecione um modelo para gerar o contrato.");
                return null;
            }
            if (edicao.getTitulo() == null || edicao.getTitulo().isBlank()) {
                aviso(FacesMessage.SEVERITY_WARN, "Informe o título.");
                return null;
            }
            // Valida o conteúdo antes de gravar uma emissão, sem imprimir o protocolo.
            if (br.edu.contratofacil.service.CanvasDocumentoService.ehCanvas(edicao.getConteudo())) {
                String normalizado = DocumentoService.sanitizar(edicao.getConteudo());
                if (!br.edu.contratofacil.service.CanvasDocumentoService.temConteudo(normalizado)) {
                    aviso(FacesMessage.SEVERITY_WARN, "O modelo está vazio. Edite e salve o conteúdo antes de emitir.");
                    return null;
                }
                edicao.setConteudo(normalizado);
            }
            edicao.setTitulo(edicao.getTitulo().strip());
            new ContratoDAO().salvar(edicao);
            return "/visualizar-contrato.xhtml?faces-redirect=true&id=" + edicao.getId();
        } catch (IllegalArgumentException e) {
            aviso(FacesMessage.SEVERITY_ERROR, "Conteúdo do modelo inválido. Revise o editor antes de emitir.");
            return null;
        } catch (SQLException e) {
            erro(e);
            return null;
        }
    }

    public void excluir(Long id) {
        try {
            new ContratoDAO().excluir(id);
            pesquisar();
            aviso(FacesMessage.SEVERITY_INFO, "Contrato excluído.");
        } catch (SQLException e) { erro(e); }
    }

    public String nomeColaborador(Long id) {
        for (Colaborador c : colaboradores) if (Objects.equals(c.getId(), id)) return c.getNome();
        return "Colaborador indisponível";
    }

    public String nomeTipo(Long id) {
        for (TipoContrato t : tipos) if (Objects.equals(t.getId(), id)) return t.getNome();
        return "Outros";
    }

    private void erro(SQLException e) {
        LOG.log(Level.WARNING, "Falha em contratos. SQLState={0}", e.getSQLState());
        aviso(FacesMessage.SEVERITY_ERROR,
                "Não foi possível concluir a operação. Confira as migrações e a conexão do PostgreSQL.");
    }

    private void aviso(FacesMessage.Severity nivel, String texto) {
        FacesContext.getCurrentInstance().addMessage(null, new FacesMessage(nivel, texto, null));
    }

    public String getPesquisa() { return pesquisa; }
    public void setPesquisa(String pesquisa) { this.pesquisa = pesquisa; }
    public Long getIdEdicao() { return idEdicao; }
    public void setIdEdicao(Long idEdicao) { this.idEdicao = idEdicao; }
    public Contrato getEdicao() { return edicao; }
    public void setEdicao(Contrato edicao) { this.edicao = edicao; }
    public List<Contrato> getLista() { return lista; }
    public List<Colaborador> getColaboradores() { return colaboradores; }
    public List<ModeloContrato> getModelosDoTipo() {
        List<ModeloContrato> resultado = new ArrayList<>();
        for (ModeloContrato m : modelos) {
            if (edicao.getTipoId() == null || Objects.equals(m.getTipoId(), edicao.getTipoId())) resultado.add(m);
        }
        return resultado;
    }
    public List<String> sugerirAssinantes(String busca) {
        String termo = busca == null ? "" : busca.toLowerCase(java.util.Locale.ROOT);
        return colaboradores.stream().map(Colaborador::getNome)
            .filter(java.util.Objects::nonNull)
            .filter(n -> n.toLowerCase(java.util.Locale.ROOT).contains(termo))
            .distinct().limit(20).toList();
    }
    public List<TipoContrato> getTipos() { return tipos; }
    public SituacaoContrato[] getSituacoes() { return SituacaoContrato.values(); }
    public String getHtmlPrevia() { return htmlPrevia; }
}
