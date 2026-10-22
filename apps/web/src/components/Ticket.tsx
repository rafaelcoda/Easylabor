/**
 * O comprovante de diária: o retrato do que o produto entrega (preço explicado, chegada por GPS, fotos, aprovação).
 * É um exemplo ilustrativo; os valores seguem a regra real: diária de R$ 200 no sábado (+25%), taxa de serviço de 5%.
 */
export function Ticket() {
  return (
    <figure className="ticket" aria-label="Exemplo de comprovante de diária">
      <div className="ticket-head">
        <div>
          <p className="ticket-kicker">Comprovante de diária</p>
          <p className="ticket-code">D-48213</p>
        </div>
        <p className="ticket-job">Pintor<br /><span>Botafogo, sábado 24/10</span></p>
      </div>
      <div className="ticket-perf" aria-hidden="true" />
      <div className="ticket-body">
        <dl className="ticket-price">
          <div><dt>Diária do profissional</dt><dd>R$ 200,00</dd></div>
          <div><dt>Adicional de sábado (+25%)</dt><dd>R$ 50,00</dd></div>
          <div><dt>Taxa de serviço</dt><dd>R$ 12,50</dd></div>
          <div className="total"><dt>Total</dt><dd>R$ 262,50</dd></div>
        </dl>
        <ol className="ticket-log">
          <li style={{ ['--i' as string]: 0 }}><span className="tick" aria-hidden="true" /><div><b>Chegada confirmada por GPS</b><small>07:58, a 40 m do endereço</small></div></li>
          <li style={{ ['--i' as string]: 1 }}><span className="tick" aria-hidden="true" /><div><b>Fotos do resultado</b><small>4 de 4 enviadas às 16:02</small></div></li>
          <li style={{ ['--i' as string]: 2 }}><span className="tick ok" aria-hidden="true" /><div><b>Aprovado pelo cliente</b><small>Repasse liberado ao profissional</small></div></li>
        </ol>
      </div>
      <figcaption className="ticket-foot">Exemplo ilustrativo</figcaption>
    </figure>
  );
}
