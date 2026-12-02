package br.edu.contratofacil.bean;

import br.edu.contratofacil.dao.ModeloContratoDAO;
import br.edu.contratofacil.dao.TipoContratoDAO;
import br.edu.contratofacil.model.ModeloContrato;
import br.edu.contratofacil.model.TipoContrato;
import br.edu.contratofacil.service.DocumentoService;
import jakarta.annotation.PostConstruct;
import jakarta.faces.application.FacesMessage;
import jakarta.faces.context.FacesContext;
import jakarta.faces.view.ViewScoped;
import jakarta.inject.Named;
import java.io.Serializable;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;

@Named("modeloContratoBean")
@ViewScoped
/**
 * Responsabilidade da camada de apresentação.
 * Gerencia a listagem, edição e gravação dos modelos reutilizáveis.
 *  * A folha A4 é desenhada no navegador; ao salvar, o conteúdo vai ao
 *  * DocumentoService para validação antes de chegar ao banco.
 */
public class ModeloContratoBean implements Serializable {
    private static final long serialVersionUID = 1L;
    private static final Logger LOG = Logger.getLogger(ModeloContratoBean.class.getName());

    private String pesquisa = "";
    private Long idEdicao;
    private ModeloContrato edicao = new ModeloContrato();
    private List<ModeloContrato> lista = new ArrayList<>();
    private List<TipoContrato> tipos = new ArrayList<>();
    private List<br.edu.contratofacil.model.TagPersonalizada> tags = new ArrayList<>();

    @PostConstruct
    public void iniciar() {
        pesquisar();
        try {
            tipos = new TipoContratoDAO().listar(false);
            tags = new br.edu.contratofacil.dao.TagPersonalizadaDAO().listar(true);
        } catch (SQLException e) { erroBanco(e); }
    }

    // Apenas os identificadores e rótulos vão para a lista do navegador.
    // O restante da ficha é consultado no servidor somente para a pessoa escolhida.
    public record OpcaoColaborador(Long id, String nome, String matricula) implements Serializable {
        public Long getId() { return id; }
        public String getNome() { return nome; }
        public String getMatricula() { return matricula; }
    }

    public List<OpcaoColaborador> getColaboradoresPrevia() {
        try {
            return new br.edu.contratofacil.dao.ColaboradorDAO().listar("").stream()
                    .map(c -> new OpcaoColaborador(c.getId(), c.getNome(), c.getMatricula())).toList();
        } catch (SQLException e) {
            LOG.log(Level.WARNING, "Falha ao listar colaboradores para prévia. SQLState={0}", e.getSQLState());
            return List.of();
        }
    }

    // Prévia não altera edicao, não grava o modelo e não gera contrato.
    // O conteúdo em edição é enviado separadamente por AJAX e sanitizado pelo
    // mesmo renderizador empregado na emissão definitiva.
    public void renderizarPreviaReal() {
        var parametros = FacesContext.getCurrentInstance().getExternalContext().getRequestParameterMap();
        var ajax = org.primefaces.PrimeFaces.current().ajax();
        try {
            Long id = Long.valueOf(parametros.getOrDefault("cfPessoa", ""));
            String conteudo = parametros.get("cfDocumento");
            if (conteudo == null || conteudo.length() > 2_000_000)
                throw new IllegalArgumentException("Conteúdo ausente ou excede o limite.");
            var pessoa = new br.edu.contratofacil.dao.ColaboradorDAO().buscar(id);
            if (pessoa == null) {
                ajax.addCallbackParam("cfErro", "Colaborador não encontrado. Reabra o editor para atualizar a lista.");
                return;
            }
            var extras = br.edu.contratofacil.service.AssinaturaService.combinar(
                    new br.edu.contratofacil.dao.TagPersonalizadaDAO().valores(pessoa),
                    new br.edu.contratofacil.model.Contrato(), pessoa);
            String html = DocumentoService.preencher(conteudo, pessoa,
                    new br.edu.contratofacil.dao.ConfiguracaoDocumentoDAO().buscarLogo(), extras);
            ajax.addCallbackParam("cfHtml", html);
        } catch (IllegalArgumentException e) {
            ajax.addCallbackParam("cfErro", "Não foi possível montar a prévia. Confira os elementos do modelo.");
        } catch (SQLException e) {
            LOG.log(Level.WARNING, "Falha na prévia real. SQLState={0}", e.getSQLState());
            ajax.addCallbackParam("cfErro", "Não foi possível consultar a ficha do colaborador.");
        }
    }

    public void pesquisar() {
        try { lista = new ModeloContratoDAO().listar(pesquisa); }
        catch (SQLException e) { lista = new ArrayList<>(); erroBanco(e); }
    }

    public void carregarEdicao() {
        if (idEdicao == null) return;
        try {
            ModeloContrato encontrado = new ModeloContratoDAO().buscar(idEdicao);
            if (encontrado == null) {
                mensagem(FacesMessage.SEVERITY_ERROR, "Modelo não encontrado.");
                return;
            }
            // Corrige em memória documentos antigos com o protocolo envolvido em HTML.
            // A gravação só acontece quando o usuário salvar explicitamente.
            if (br.edu.contratofacil.service.CanvasDocumentoService.ehCanvas(encontrado.getConteudo()))
                encontrado.setConteudo(DocumentoService.sanitizar(encontrado.getConteudo()));
            edicao = encontrado;
        } catch (IllegalArgumentException e) {
            mensagem(FacesMessage.SEVERITY_ERROR, "Modelo inválido. O conteúdo não foi alterado.");
        } catch (SQLException e) { erroBanco(e); }
    }

    public String salvarERetornar() {
        if (edicao.getTipoId() == null || edicao.getTitulo() == null
                || edicao.getTitulo().isBlank() || edicao.getConteudo() == null) {
            mensagem(FacesMessage.SEVERITY_WARN, "Informe tipo, título e conteúdo do modelo.");
            return null;
        }
        String seguro;
        try { seguro = DocumentoService.sanitizar(edicao.getConteudo()); }
        catch (IllegalArgumentException e) {
            mensagem(FacesMessage.SEVERITY_WARN, "Revise os elementos do documento: " + e.getMessage());
            return null;
        }
        boolean canvas = br.edu.contratofacil.service.CanvasDocumentoService.ehCanvas(seguro);
        if ((canvas && !br.edu.contratofacil.service.CanvasDocumentoService.temConteudo(seguro))
                || (!canvas && org.jsoup.Jsoup.parseBodyFragment(seguro).text().isBlank()
                && !seguro.contains("{{empresa.logo}}"))) {
            mensagem(FacesMessage.SEVERITY_WARN, "Escreva o conteúdo do modelo.");
            return null;
        }
        try {
            TipoContrato t = new TipoContratoDAO().buscar(edicao.getTipoId());
            if (t == null || (!t.isAtivo() && edicao.getId() == null)) {
                mensagem(FacesMessage.SEVERITY_WARN, "Selecione um tipo de contrato ativo.");
                return null;
            }
            edicao.setConteudo(seguro);
            new ModeloContratoDAO().salvar(edicao);
            return "/modelos.xhtml?faces-redirect=true";
        } catch (SQLException e) {
            erroBanco(e);
            return null;
        }
    }

    public void excluir(Long id) {
        try {
            new ModeloContratoDAO().excluir(id);
            pesquisar();
            mensagem(FacesMessage.SEVERITY_INFO, "Modelo excluído. Contratos já gerados preservam seu texto.");
        } catch (SQLException e) { erroBanco(e); }
    }

    public String nomeTipo(Long id) {
        for (TipoContrato t : tipos) if (t.getId().equals(id)) return t.getNome();
        return "Outros";
    }

    private void erroBanco(SQLException e) {
        LOG.log(Level.WARNING, "Falha em modelos. SQLState={0}", e.getSQLState());
        mensagem(FacesMessage.SEVERITY_ERROR,
                "Não foi possível consultar ou salvar modelos. Verifique o banco e a migração 11.");
    }

    private void mensagem(FacesMessage.Severity tipo, String texto) {
        FacesContext.getCurrentInstance().addMessage(null, new FacesMessage(tipo, texto, null));
    }

    public String getPesquisa() { return pesquisa; }
    public void setPesquisa(String pesquisa) { this.pesquisa = pesquisa; }
    public Long getIdEdicao() { return idEdicao; }
    public void setIdEdicao(Long idEdicao) { this.idEdicao = idEdicao; }
    public ModeloContrato getEdicao() { return edicao; }
    public void setEdicao(ModeloContrato edicao) { this.edicao = edicao; }
    public List<ModeloContrato> getLista() { return lista; }
    public List<TipoContrato> getTipos() { return tipos; }
    public List<br.edu.contratofacil.model.TagPersonalizada> getTagsPersonalizadas() { return tags; }
    public java.util.List<br.edu.contratofacil.service.CatalogoCampos.Campo> getCampos() {
        return br.edu.contratofacil.service.CatalogoCampos.todos();
    }
    public java.util.List<br.edu.contratofacil.service.CatalogoCampos.Campo> getCamposDaFicha() {
        return getCampos().stream().filter(c -> !"Documento".equals(c.getGrupo())).toList();
    }
    public java.util.List<br.edu.contratofacil.service.CatalogoCampos.Campo> getCamposDoSistema() {
        return getCampos().stream().filter(c -> "Documento".equals(c.getGrupo())).toList();
    }
}
