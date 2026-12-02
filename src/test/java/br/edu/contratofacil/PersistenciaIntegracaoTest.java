package br.edu.contratofacil;

import br.edu.contratofacil.dao.*;
import br.edu.contratofacil.model.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;

import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Exercita DAOs e vínculos com PostgreSQL quando a variável
 *  * RUN_DB_INTEGRATION habilita a execução no ambiente preparado.
 */
class PersistenciaIntegracaoTest {
    @Test void diagnosticoDeInicializacaoUsaTabelaReal() throws Exception {
        // Assim como os demais testes JDBC, exige um ambiente de integração preparado.
        Assumptions.assumeTrue("true".equals(System.getenv("RUN_DB_INTEGRATION")));
        br.edu.contratofacil.db.DiagnosticoConexao.verificar();
    }

    @Test void indicadoresDaVisaoGeralLeemOBancoReal() {
        Assumptions.assumeTrue("true".equals(System.getenv("RUN_DB_INTEGRATION")));
        var inicio=new br.edu.contratofacil.bean.InicioBean();
        inicio.carregar();
        assertTrue(inicio.isDisponivel(),"O dashboard deve consultar as tabelas do projeto.");
        assertTrue(inicio.getColaboradores()>=0);
        assertTrue(inicio.getModelos()>=0);
        assertTrue(inicio.getContratos()>=inicio.getRascunhos());
        assertTrue(inicio.getRecentes().size()<=5);
    }

    @Test void tagsPersonalizadasUsamFichaEVariaveisDoSistema() throws Exception {
        Assumptions.assumeTrue("true".equals(System.getenv("RUN_DB_INTEGRATION")));
        TagPersonalizada tag = new TagPersonalizada();
        tag.setCodigo("ci_" + Long.toString(System.nanoTime(), 36));
        tag.setNome("Tag automatizada da integração");
        tag.setTipo("TEXTO_FIXO");
        tag.setValorFixo("Valor acadêmico");
        TagPersonalizadaDAO dao = new TagPersonalizadaDAO();
        dao.salvar(tag);
        assertNotNull(tag.getId());
        Colaborador pessoa = new Colaborador();
        pessoa.setNome("Maria de Teste");
        String textoFixo = br.edu.contratofacil.service.DocumentoService.preencher(
            "<p>" + tag.getTag() + "</p>", pessoa, dao.valores(pessoa));
        assertTrue(textoFixo.contains("Valor acadêmico"), textoFixo);
        tag.setTipo("CAMPO_FICHA");
        tag.setReferencia("colaborador.nome");
        dao.salvar(tag);
        String campoFicha = br.edu.contratofacil.service.DocumentoService.preencher(
            "<p>" + tag.getTag() + "</p>", pessoa, dao.valores(pessoa));
        assertTrue(campoFicha.contains("Maria de Teste"), campoFicha);
        tag.setTipo("ANO_ATUAL");
        dao.salvar(tag);
        String ano = br.edu.contratofacil.service.DocumentoService.preencher(
            "<p>" + tag.getTag() + "</p>", pessoa, dao.valores(pessoa));
        assertTrue(ano.contains(Integer.toString(java.time.ZonedDateTime.now(
            java.time.ZoneId.of("America/Sao_Paulo")).getYear())), ano);
    }

    @Test void naoPermiteAlterarCodigoDeTagJaUsadaEmModelo() throws Exception {
        Assumptions.assumeTrue("true".equals(System.getenv("RUN_DB_INTEGRATION")));
        TagPersonalizada tag = new TagPersonalizada();
        String codigo = "ci_" + Long.toString(System.nanoTime(), 36);
        tag.setCodigo(codigo);
        tag.setNome("Tag para conferir identificador");
        tag.setTipo("TEXTO_FIXO");
        tag.setValorFixo("Teste");
        TagPersonalizadaDAO dao = new TagPersonalizadaDAO();
        dao.salvar(tag);
        try {
            // O navegador desabilita o campo, mas uma requisição forjada
            // poderia tentar alterá-lo: a regra deve existir também no DAO.
            tag.setCodigo("outra_" + codigo);
            tag.setNome("Nome que não pode ser salvo");
            var erro = assertThrows(java.sql.SQLException.class, () -> dao.salvar(tag));
            assertEquals("22023", erro.getSQLState());
            try (var conexao = br.edu.contratofacil.db.Conexao.abrir();
                 var consulta = conexao.prepareStatement(
                     "SELECT codigo,nome FROM public.tags_personalizadas WHERE id=?")) {
                consulta.setLong(1, tag.getId());
                try (var resultado = consulta.executeQuery()) {
                    assertTrue(resultado.next());
                    assertEquals(codigo, resultado.getString("codigo"));
                    assertEquals("Tag para conferir identificador", resultado.getString("nome"));
                }
            }
            tag.setCodigo(codigo);
            tag.setNome("Nome editado normalmente");
            dao.salvar(tag);
        } finally {
            try (var conexao = br.edu.contratofacil.db.Conexao.abrir();
                 var delete = conexao.prepareStatement("DELETE FROM public.tags_personalizadas WHERE id=?")) {
                delete.setLong(1, tag.getId());
                delete.executeUpdate();
            }
        }
    }

    @Test void previaModeloCanvasSemColaboradorMostraFolhaNaoProtocolo() throws Exception {
        Assumptions.assumeTrue("true".equals(System.getenv("RUN_DB_INTEGRATION")));
        List<TipoContrato> tipos = new TipoContratoDAO().listar(true);
        assertFalse(tipos.isEmpty());
        ModeloContrato modelo = new ModeloContrato();
        modelo.setTitulo("Prévia sem colaborador");
        modelo.setTipoId(tipos.get(0).getId());
        String texto = "<p>Contrato de {{colaborador.nome}}</p>";
        String codificado = java.util.Base64.getEncoder().encodeToString(
            texto.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        modelo.setConteudo(br.edu.contratofacil.service.CanvasDocumentoService.CABECALHO
            + "T|20|20|450|110|" + codificado + "\n");
        ModeloContratoDAO dao = new ModeloContratoDAO();
        dao.salvar(modelo);
        try {
            var bean = new br.edu.contratofacil.bean.ContratoBean();
            bean.iniciar();
            assertTrue(bean.getModelosDoTipo().stream().anyMatch(m -> m.getId().equals(modelo.getId())));
            bean.getEdicao().setModeloId(modelo.getId());
            bean.selecionarModelo();
            assertEquals(modelo.getTipoId(), bean.getEdicao().getTipoId());
            assertTrue(bean.getModelosDoTipo().stream().allMatch(m -> modelo.getTipoId().equals(m.getTipoId())));
            assertTrue(bean.getHtmlPrevia().contains("cf-canvas-documento"),
                "Prévia precisa mostrar a folha visual em vez do protocolo CFCANVAS1.");
            assertFalse(bean.getHtmlPrevia().startsWith("CFCANVAS1"));
        } finally {
            dao.excluir(modelo.getId());
        }
    }

    @Test void criaModeloEGeraContratoComTipoEColaborador() throws Exception {
        Assumptions.assumeTrue("true".equals(System.getenv("RUN_DB_INTEGRATION")),
                "Teste de banco executado somente no job PostgreSQL da integração.");

        List<TipoContrato> tipos = new TipoContratoDAO().listar(true);
        assertFalse(tipos.isEmpty(), "A migração de tipos precisa estar aplicada.");
        Long tipoId = tipos.get(0).getId();

        Colaborador colaborador = new Colaborador();
        colaborador.setNome("Colaborador de Teste CI");
        colaborador.setMatricula("CI" + System.nanoTime() % 100000000000000000L);
        colaborador.setCargo("Analista");
        colaborador.setCidade("Passo Fundo");
        colaborador.setEstadoCivil("Solteiro(a)");
        colaborador.setComplemento("Apto 42");
        colaborador.setSalario(new java.math.BigDecimal("3250.75"));
        ModeloContrato modelo = new ModeloContrato();
        modelo.setTitulo("Modelo da integração");
        modelo.setConteudo("<p>Olá {{colaborador.nome}}. Cidade: {{colaborador.cidade}}. "
            + "Estado civil: {{colaborador.estadoCivil}}. "
            + "Complemento: {{colaborador.complemento}}. "
            + "Salário: {{colaborador.salario}}</p>");
        modelo.setTipoId(tipoId);
        Contrato contrato = new Contrato();
        contrato.setGestorNome("Gestora Teste");
        contrato.setTestemunha1Nome("Testemunha Teste");
        try {
            new ColaboradorDAO().salvar(colaborador);
            assertNotNull(colaborador.getId());
            Colaborador ficha = new ColaboradorDAO().buscar(colaborador.getId());
            assertEquals("Analista", ficha.getCargo());
            assertEquals("Passo Fundo", ficha.getCidade());
            String preenchido = br.edu.contratofacil.service.DocumentoService.preencher(
                modelo.getConteudo(), ficha);
            String texto = org.jsoup.Jsoup.parseBodyFragment(preenchido).text();
            assertTrue(texto.contains("Colaborador de Teste CI"), texto);
            assertTrue(texto.contains("Passo Fundo"), texto);
            assertTrue(texto.contains("Solteiro(a)"), texto);
            assertTrue(texto.contains("Apto 42"), texto);
            assertTrue(texto.contains("3.250,75"), texto);
            assertFalse(texto.contains("{{colaborador."), texto);

            new ModeloContratoDAO().salvar(modelo);
            assertNotNull(modelo.getId());
            assertEquals(tipoId, new ModeloContratoDAO().buscar(modelo.getId()).getTipoId());

            contrato.setColaboradorId(colaborador.getId());
            contrato.setModeloId(modelo.getId());
            contrato.setTipoId(tipoId);
            contrato.setTitulo("Documento de teste");
            contrato.setConteudo(modelo.getConteudo());
            new ContratoDAO().salvar(contrato);
            assertNotNull(contrato.getId());
            assertEquals(modelo.getConteudo(), new ContratoDAO().buscar(contrato.getId()).getConteudo());
            Contrato persistido = new ContratoDAO().buscar(contrato.getId());
            assertEquals("Gestora Teste", persistido.getGestorNome());
            assertEquals("Testemunha Teste", persistido.getTestemunha1Nome());
            String assinaturas = br.edu.contratofacil.service.DocumentoService.preencher(
                "<p>{{assinatura.colaborador}}</p><p>{{assinatura.gestor}}</p>",
                colaborador, br.edu.contratofacil.service.AssinaturaService.combinar(
                    java.util.Map.of(), persistido, colaborador));
            assertTrue(assinaturas.contains("Gestora Teste"));

            modelo.setConteudo("<p>Texto novo que não pode alterar contrato antigo</p>");
            new ModeloContratoDAO().salvar(modelo);
            assertEquals(contrato.getConteudo(),
                    new ContratoDAO().buscar(contrato.getId()).getConteudo());

            colaborador.setCargo("Coordenador");
            new ColaboradorDAO().salvar(colaborador);
            assertEquals("Coordenador", new ColaboradorDAO().buscar(colaborador.getId()).getCargo());

        } finally {
            if (contrato.getId() != null) new ContratoDAO().excluir(contrato.getId());
            if (modelo.getId() != null) new ModeloContratoDAO().excluir(modelo.getId());
            if (colaborador.getId() != null) new ColaboradorDAO().excluir(colaborador.getId());
        }
    }
}
